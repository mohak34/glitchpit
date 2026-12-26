mod rooms;

use rooms::{Point, Room, ROOMS};
use serde::Serialize;
use std::{cell::RefCell, collections::VecDeque};

pub const VERSION: u32 = 1;
const JUMP: u32 = 4;
const USE: u32 = 8;
const REWIND: u32 = 16;
const HISTORY: usize = 180;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct World {
    x: i32,
    y: i32,
    vy: i32,
    grounded: bool,
    loose: bool,
    carrying: bool,
    plugged: bool,
    switched: bool,
    open: bool,
    dead: bool,
    won: bool,
}

impl World {
    fn near(self, [x, y]: Point) -> bool {
        (self.x - x).abs() <= 13 && (self.y - y).abs() <= 13
    }
}

#[derive(Serialize)]
pub struct Frame {
    tick: u32,
    history: usize,
    #[serde(flatten)]
    world: World,
}

pub struct Game {
    room: &'static Room,
    fault: u32,
    world: World,
    past: VecDeque<World>,
    tick: u32,
    buttons: u32,
}

impl Game {
    pub fn new(level: usize, fault: u32) -> Self {
        let room = &ROOMS[level];
        Self {
            room,
            fault,
            world: World {
                x: 28,
                y: room.platforms[0][1],
                vy: 0,
                grounded: true,
                loose: true,
                carrying: false,
                plugged: false,
                switched: false,
                open: false,
                dead: false,
                won: false,
            },
            past: VecDeque::with_capacity(HISTORY),
            tick: 0,
            buttons: 0,
        }
    }

    pub fn frame(&self) -> Frame {
        Frame {
            tick: self.tick,
            history: self.past.len(),
            world: self.world,
        }
    }

    pub fn step(&mut self, mask: u32) {
        self.tick += 1;
        let before = self.world;
        let w = &mut self.world;
        let room = self.room;
        let bug = self.fault;
        let pressed = mask & !self.buttons;
        self.buttons = mask;
        if mask & REWIND != 0 {
            self.buttons = 0;
            if let Some(saved) = self.past.pop_back() {
                *w = saved;
                if bug == 1 && before.carrying && saved.loose {
                    w.carrying = true;
                }
                if bug == 7 && before.vy == -15 {
                    w.vy = -15;
                }
                if bug == 9 && before.dead && saved.carrying {
                    w.loose = true;
                }
            }
            return;
        }
        if w.dead || w.won {
            return;
        }
        if self.past.len() == HISTORY {
            self.past.pop_front();
        }
        self.past.push_back(before);

        let dx = 2 * ((mask >> 1 & 1) as i32 - (mask & 1) as i32);
        w.x = (w.x + dx).clamp(6, 378);
        let double = bug == 6 && w.carrying && w.vy == 0;
        w.vy = if pressed & JUMP != 0 && (w.grounded || double) {
            -10
        } else {
            (w.vy + 1).min(12)
        };
        w.y += w.vy;
        w.grounded = false;
        if let Some(top) = room
            .platforms
            .iter()
            .filter_map(|&[left, top, width]| {
                ((left..left + width).contains(&w.x) && before.y <= top && top <= w.y)
                    .then_some(top)
            })
            .min()
        {
            w.y = top;
            let bounce = room
                .spring
                .is_some_and(|[x, y]| y == top && (x - w.x).abs() <= 9);
            w.grounded = !bounce || (bug == 5 && dx < 0);
            w.vy = if w.grounded { 0 } else { -15 };
        }

        if pressed & USE != 0 {
            if w.near(room.cell) && w.loose {
                if !(bug == 8 && !before.grounded && w.grounded) {
                    w.loose = false;
                    w.carrying = true;
                }
            } else if w.near(room.socket) {
                std::mem::swap(&mut w.plugged, &mut w.carrying);
            } else if room.switch.is_some_and(|p| w.near(p)) && !(bug == 3 && w.carrying) {
                w.switched = !w.switched;
            }
        }
        w.open = w.plugged && (room.switch.is_none() || w.switched);
        if bug == 2 && before.plugged && !w.plugged {
            w.open = true;
        }
        if bug == 10 && !before.plugged && w.plugged && !before.grounded {
            w.open = false;
        }
        let hit = room.laser.is_some_and(|[x, y, height]| {
            !w.switched && (w.x - x).abs() <= 5 && y - height < w.y && w.y <= y + 15
        });
        w.dead = w.y > 216 || (hit && !(bug == 4 && w.carrying));
        w.won = !w.dead && w.open && w.near(room.exit);
    }
}

// One instance per host thread (one per browser WASM instance). Strings live
// until the next observe/describe call; callers copy before advancing.
thread_local! {
    static GAME: RefCell<Game> = RefCell::new(Game::new(0, 0));
    static JSON: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

fn encode(value: &impl Serialize) -> *const u8 {
    JSON.with_borrow_mut(|data| {
        data.clear();
        serde_json::to_writer(&mut *data, value).unwrap();
        data.push(0);
        data.as_ptr()
    })
}

#[no_mangle]
pub extern "C" fn version() -> u32 {
    VERSION
}

#[no_mangle]
pub extern "C" fn reset(level: u32, fault: u32) -> u32 {
    if level >= 5 || (fault != 0 && (fault - 1) / 2 != level) {
        return 0;
    }
    GAME.with_borrow_mut(|g| *g = Game::new(level as usize, fault));
    1
}

#[no_mangle]
pub extern "C" fn step(mask: u32) {
    GAME.with_borrow_mut(|g| g.step(mask & 31));
}

#[no_mangle]
pub extern "C" fn observe() -> *const u8 {
    GAME.with_borrow(|g| encode(&g.frame()))
}

#[no_mangle]
pub extern "C" fn describe() -> *const u8 {
    GAME.with_borrow(|g| encode(g.room))
}
