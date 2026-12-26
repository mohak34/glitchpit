use serde::Serialize;

pub type Point = [i32; 2];

#[derive(Serialize)]
pub struct Room {
    pub name: &'static str,
    pub platforms: &'static [[i32; 3]],
    pub cell: Point,
    pub socket: Point,
    pub exit: Point,
    pub switch: Option<Point>,
    pub laser: Option<[i32; 3]>,
    pub spring: Option<Point>,
}

pub const ROOMS: [Room; 5] = [
    Room {
        name: "Cold start",
        platforms: &[[0, 184, 128], [132, 152, 98], [238, 120, 146]],
        cell: [88, 184],
        socket: [182, 152],
        exit: [350, 120],
        switch: None,
        laser: None,
        spring: None,
    },
    Room {
        name: "Tripwire",
        platforms: &[[0, 184, 128], [138, 152, 98], [244, 116, 140]],
        cell: [102, 184],
        socket: [292, 116],
        exit: [352, 116],
        switch: Some([54, 184]),
        laser: Some([194, 152, 116]),
        spring: None,
    },
    Room {
        name: "Kickback",
        platforms: &[[0, 184, 126], [140, 96, 108], [258, 136, 126]],
        cell: [172, 96],
        socket: [304, 136],
        exit: [354, 136],
        switch: Some([222, 96]),
        laser: Some([272, 136, 116]),
        spring: Some([108, 184]),
    },
    Room {
        name: "Return feed",
        platforms: &[[0, 176, 128], [134, 96, 82], [220, 176, 164]],
        cell: [164, 96],
        socket: [56, 176],
        exit: [354, 176],
        switch: Some([264, 176]),
        laser: Some([312, 176, 132]),
        spring: Some([100, 176]),
    },
    Room {
        name: "Last light",
        platforms: &[
            [0, 184, 128],
            [142, 104, 80],
            [230, 144, 76],
            [322, 104, 62],
        ],
        cell: [190, 104],
        socket: [270, 144],
        exit: [352, 104],
        switch: Some([68, 184]),
        laser: Some([244, 144, 134]),
        spring: Some([112, 184]),
    },
];
