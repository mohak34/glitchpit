import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { build } from 'vite';

const data = (path, mime) => `data:${mime};base64,${readFileSync(`static${path}`, 'base64')}`;
const assets = {
  '/sim.wasm': data('/sim.wasm', 'application/wasm'),
  '/results.json': data('/results.json', 'application/json'),
  '/bot.svg': data('/bot.svg', 'image/svg+xml'),
};
for (const file of readdirSync('static/sfx')) {
  assets[`/sfx/${file}`] = data(`/sfx/${file}`, 'audio/mpeg');
}
const [{ output }] = await build({
  configFile: false,
  plugins: [svelte()],
  publicDir: 'static',
  define: { 'import.meta.env.GLITCHPIT_ASSETS': JSON.stringify(assets) },
  build: {
    write: false,
    lib: { entry: 'src/offline.ts', formats: ['iife'], name: 'Glitchpit' },
  },
});
const js = output.find((file) => file.type === 'chunk').code;
const css = output
  .find((file) => file.fileName.endsWith('.css'))
  .source.replace(/\/fonts\/[\w-]+\.woff2/g, (path) => data(path, 'font/woff2'));
const licenses = readdirSync('static/fonts')
  .filter((file) => file.endsWith('.txt'))
  .map((file) => readFileSync(`static/fonts/${file}`, 'utf8'))
  .join('\n');
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Glitchpit</title><style>${css}</style></head>
<body><!-- ${licenses} --><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
writeFileSync('build/glitchpit.html', html);
console.log(`build/glitchpit.html · ${Buffer.byteLength(html)} bytes`);
