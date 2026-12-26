"""Hand-built regression traces. Never mounted into the runner."""

from pit import JUMP, LEFT, REWIND, RIGHT, USE


def route(*targets: int | str) -> list[int]:
    x = 28
    inputs: list[int] = []
    for mark in targets:
        if isinstance(mark, int):
            inputs.extend([RIGHT if mark > x else LEFT] * (abs(mark - x) // 2))
            x = mark
        else:
            inputs.extend({"u": USE, "j": JUMP, "r": REWIND, ".": 0}[c] for c in mark)
    return inputs


SOLUTIONS = [
    route(86, "u", 108, "j", 180, "u", 214, "j", 350),
    route(54, "u", 102, "u", 108, "j", 214, "j", 292, "u", 352),
    route(172, "u", 222, "u", 304, "u", 354),
    route(164, "u", 118, "........j", 56, "u", 264, "u", 354),
    route(68, "u", 190, "u", 270, "u", 298, "j", 352),
]

LAND = "j" + "." * 19 + "u"
WITNESSES = [
    ({"cell", "rewind"}, route(88, "ur")),
    ({"gate"}, route(88, "u", 110, "j", 182, "u.u")),
    ({"switch"}, route(102, "u", 54, "u")),
    ({"hazard"}, route(102, "u", 110, "j", 190)),
    ({"spring"}, route(98, "j", 124, 110)),
    ({"motion"}, route(172, "uj", "." * 10, "j")),
    ({"rewind"}, route(92, "r")),
    ({"use"}, route(164, LAND)),
    ({"cell", "rewind"}, route(190, "u", 240, "r")),
    ({"gate"}, route(68, "u", 190, "u", 270, LAND)),
]
