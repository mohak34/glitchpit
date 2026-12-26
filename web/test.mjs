import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { unpack } from './src/lib/sim.ts';

const output = process.env.SCREENSHOTS;
if (output) mkdirSync(output, { recursive: true });
const results = JSON.parse(readFileSync('build/results.json'));
const errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME });
const url = 'http://127.0.0.1/';
async function open(width, height, touch = false) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => {
    console.error(e);
    errors.push(e.message);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(m.text());
      errors.push(m.text());
    }
  });
  await page.route('**/*', (route) => {
    const request = route.request().url();
    assert.ok(request.startsWith(url));
    const path = resolve('build', new URL(request).pathname.slice(1) || 'index.html');
    assert.ok(path.startsWith(resolve('build') + '/') && existsSync(path), path);
    return route.fulfill({ path });
  });
  await page.goto(url);
  await page.locator('canvas').waitFor();
  await page.evaluate(() => document.fonts.ready);
  return page;
}
async function shot(p, name) {
  await p.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
  assert.equal(
    await p.locator('body').evaluate((b) => b.scrollWidth <= innerWidth),
    true,
    `overflow: ${name}`,
  );
  assert.equal(await p.getByText('Renderer stopped').count(), 0);
  if (output) await p.screenshot({ path: resolve(output, `${name}.png`), fullPage: true });
}
const button = (p, name) => p.getByRole('button', { name, exact: true });
try {
  const p = await open(1440, 900);
  await shot(p, 'pump');
  for (let i = 1; i < 5; i++) {
    await p.locator('.steps button').nth(i).click();
    await shot(p, `room${i + 1}`);
  }
  await button(p, 'Select room').click();
  await p.locator('dialog button').nth(1).click();
  await p.keyboard.down('d');
  await p.waitForFunction(() => Number(document.querySelector('.clock').textContent) > 0.12);
  await p.keyboard.up('d');
  await p.keyboard.press('p');
  await p.getByText('Paused', { exact: true }).waitFor();
  await p.keyboard.press('Backspace');
  assert.equal((await p.locator('.clock').textContent()).trim(), '0.00');
  await button(p, 'Glitch hunt').click();
  await p.getByText('Show hint').click();
  await p.getByText('Rival ghost').click();
  await shot(p, 'hunt');
  await button(p, 'Replays').click();
  await button(p, 'Play replay').click();
  await p.getByText(/loose: false|carrying: false/).waitFor();
  await shot(p, 'replay');
  await button(p, 'Previous frame').click();
  assert.match(await p.locator('.delta').textContent(), /identical/);
  await p.getByLabel('Ghost', { exact: true }).selectOption('1');
  await p.getByLabel('Recording').selectOption('1');
  await p.getByText(/Jump to glitch/).click();
  assert.match(await p.locator('.delta').textContent(), /carrying:/);
  await button(p, 'Leaderboard').click();
  await shot(p, 'scores');
  assert.equal(await p.locator('tbody tr').count(), results.runs.length);
  await p.locator('tbody tr').nth(1).getByRole('button').click();
  await p.locator('.matrix button:enabled').first().click();
  assert.match(await p.locator('.target').textContent(), /Opus/);
  await p.close();

  const phone = await open(390, 844, true);
  await shot(phone, 'phone');
  await phone.locator('.controls button').nth(1).tap();
  await phone.waitForFunction(() => Number(document.querySelector('.clock').textContent) > 0);
  await button(phone, 'Restart').tap();
  await button(phone, 'Select room').tap();
  await phone.locator('dialog button').nth(2).tap();
  await shot(phone, 'phone2');
  await button(phone, 'Replays').tap();
  await phone.getByText(/Jump to glitch/).tap();
  await shot(phone, 'phone-replay');
  await button(phone, 'Leaderboard').tap();
  await shot(phone, 'phone-scores');
  await phone.setViewportSize({ width: 844, height: 390 });
  await button(phone, 'Play').tap();
  await shot(phone, 'landscape');
  const status = await phone.locator('.status').boundingBox();
  assert.ok(status.y + status.height <= 390, 'Landscape HUD must fit');
  await phone.setViewportSize({ width: 320, height: 568 });
  await shot(phone, 'small');
  await phone.close();
  console.log('Production keyboard, touch, menus, replay scrubbing, ghost comparison and results passed');

  // Drive the real input handlers with a deterministic animation clock, one 60 Hz frame per call.
  const test = await open(1280, 800);
  await test.addInitScript(() => {
    let t = 0;
    const callbacks = new Map();
    let token = 0;
    window.requestAnimationFrame = (fn) => {
      callbacks.set(++token, fn);
      return token;
    };
    window.cancelAnimationFrame = (n) => callbacks.delete(n);
    window.advance = () => {
      if (!t) t = performance.now() + 100;
      t += 16.667;
      const batch = [...callbacks.values()];
      callbacks.clear();
      for (const fn of batch) fn(t);
    };
  });
  await test.reload();
  await test.waitForSelector('canvas', { state: 'attached' });
  await test.evaluate(() => {
    window.advance();
    window.advance();
  });
  for (const tape of [...results.exits, ...results.gold]) {
    const message = await test.evaluate(
      async ({ fault, level, keys }) => {
        const click = (sel, i = 0) => document.querySelectorAll(sel)[i].click();
        click('nav button', fault ? 1 : 0);
        await Promise.resolve();
        click('.chooser');
        await Promise.resolve();
        click('.choices button', fault ? fault - 1 : level);
        await Promise.resolve();
        const codes = ['KeyA', 'KeyD', 'Space', 'KeyE', 'KeyR'];
        let last = 0;
        for (const mask of [...keys, 0]) {
          codes.forEach((code, i) => {
            const bit = 1 << i;
            if ((last ^ mask) & bit)
              window.dispatchEvent(new KeyboardEvent(mask & bit ? 'keydown' : 'keyup', { code }));
          });
          last = mask;
          window.advance();
          await Promise.resolve();
        }
        return document.querySelector('.overlay h2')?.textContent || document.body.innerText;
      },
      { ...tape, keys: unpack(tape) },
    );
    assert.match(message || '', tape.fault ? /Glitch found/ : /cleared|Last exit/, JSON.stringify(tape));
  }
  assert.equal(
    await test.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('pit-best-v1'))).length),
    15,
  );
  await test.close();
  console.log('All five exits and ten human glitch challenges completed via production controls');

  const offline = await browser.newPage({ offline: true });
  offline.setDefaultTimeout(5000);
  offline.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  offline.on('pageerror', (e) => errors.push(e.message));
  await offline.goto(pathToFileURL('build/glitchpit.html').href);
  await button(offline, 'Glitch hunt').click();
  await button(offline, 'Frame mode').click();
  for (let i = 0; i < 24; i++) await offline.keyboard.press('d');
  await offline.keyboard.press('e');
  await offline.keyboard.press('r');
  await offline.getByText('Glitch found!').waitFor();
  await shot(offline, 'discovery');
  await offline.reload();
  await button(offline, 'Replays').click();
  await offline.getByLabel('Recording').selectOption({ label: 'Personal best · 26t' });
  await offline.getByText(/Jump to glitch/).click();
  assert.match(await offline.locator('.delta').textContent(), /carrying:/);
  assert.deepEqual(errors, []);
  console.log('Standalone HTML found a glitch, persisted it and replayed it with the network disabled');
} finally {
  await browser.close();
}
