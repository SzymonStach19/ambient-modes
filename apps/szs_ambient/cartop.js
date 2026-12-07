'use strict';
/**
 * cartop.js - an X5 (G05) seen from straight above, the roof cut away so the cabin shows: bumpers, kidney grille,
 * headlights, bonnet creases, windscreen, mirrors, wheels, rear window, tailgate and tail lights outside; dash,
 * steering wheel, centre console, front seats and the rear bench inside. Pure drawing on kit/canvas, Node 8.
 *
 * The body is drawn row by row from a width profile (half-width along the length), so it has the car's rounded
 * nose and tail and its wheel arches without paths or clipping.
 *
 *   const car = drawCar(cv, { x, y, w, h })     the car (cache it: G.layer), -> carGeom(box)
 *   drawGlow(cv, car, { rgb, bright })          the ambient light's faint wash over the cabin
 *   carGeom(box).at(px, py) -> [x, y] on the screen for a light place (lin.js: x 0 driver side .. 1 passenger side,
 *                     y 0 dash .. 1 boot)
 *   car.cabin -> { x, y, w, h }   the open cabin on the screen
 */
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const hex2 = (x) => ('0' + Math.max(0, Math.min(255, Math.round(x))).toString(16)).slice(-2);
const a = (hex, k) => hex + hex2(k * 255);

/* the car's length split (t: 0 front bumper .. 1 rear bumper) */
const T = { hoodEnd: 0.28, glassEnd: 0.365, cabinEnd: 0.80, rearGlassEnd: 0.875 };

/** Half-width (0..1 of the half-width) at t: rounded nose and tail, a little wider over the wheels. */
function halfAt(t) {
    const front = 0.1, rear = 0.075;                  // corner radii as a share of the length
    let k = 1;
    // the bonnet narrows a little towards the nose, the nose and the tail are rounded
    if (t < 0.3) k *= 0.93 + 0.07 * Math.sin(t / 0.3 * Math.PI / 2);
    if (t < front) { const u = (front - t) / front; k *= 0.66 + 0.34 * Math.sqrt(Math.max(0, 1 - u * u)); }
    else if (t > 1 - rear) { const u = (t - (1 - rear)) / rear; k *= 0.74 + 0.26 * Math.sqrt(Math.max(0, 1 - u * u)); }
    // the wheel arches: a soft bulge over each axle, the waist between them
    const arch = (c) => Math.exp(-Math.pow((t - c) / 0.07, 2));
    k *= 0.965 + 0.035 * Math.max(arch(0.18), arch(0.8));
    return k;
}

/** Fill the body profile scaled by f (1: the body itself) with a colour, row by row. */
function profile(cv, cx, y0, len, half, f, col, from, to) {
    const a0 = from == null ? 0 : from, a1 = to == null ? 1 : to;
    for (let py = Math.floor(y0 + a0 * len); py < y0 + a1 * len; py++) {
        const t = (py + 0.5 - y0) / len;
        if (t < 0 || t > 1) continue;
        const hw = half * halfAt(t) * f;
        cv.fillRect(cx - hw, py, 2 * hw, 1, col);
    }
}

/** Where things are: the light places on the screen and the open cabin, without drawing (the same for a box). */
function carGeom(box) {
    const len = box.h, half = Math.min(box.w / 2, len * 0.245), cx = box.x + box.w / 2, y0 = box.y, door = 16;
    const Y = (t) => y0 + t * len;
    const HW = (t) => half * halfAt(t);
    const cabin = { x: cx - HW(0.6) + door, y: Y(T.glassEnd), w: 2 * (HW(0.6) - door), h: Y(T.cabinEnd) - Y(T.glassEnd) };
    // a light place -> the screen: x across the cabin (the doors' lights on the doors), y from the dash to the boot
    const at = (fx, fy) => {
        const t = T.glassEnd + 0.02 + (clamp01((fy - 0.1) / 0.8)) * (T.cabinEnd - T.glassEnd - 0.03);
        const inner = HW(t) - door / 2;
        return [cx - inner + fx * 2 * inner, Y(t)];
    };
    return { at, cabin, cx, half, Y, HW, len, y0, door };
}

/** The ambient light's wash on the cabin's trim, strongest along the doors (drawn over the car each frame). */
function drawGlow(cv, g, glow) {
    if (!glow) return;
    const cab = g.cabin, c = '#' + glow.rgb.map(hex2).join(''), k = 0.06 + 0.1 * clamp01(glow.bright / 100);
    cv.roundRect(cab.x, cab.y, cab.w, cab.h, 14, a(c, k * 0.3));
    cv.roundRect(cab.x, cab.y + 10, 14, cab.h - 20, 7, a(c, k));
    cv.roundRect(cab.x + cab.w - 14, cab.y + 10, 14, cab.h - 20, 7, a(c, k));
}

/** The car itself (no light): drawn once into a cached layer. -> carGeom(box) */
function drawCar(cv, box) {
    const g = carGeom(box), len = g.len, half = g.half, cx = g.cx, y0 = g.y0, Y = g.Y, HW = g.HW;

    // the shadow on the ground, soft (a few layers)
    [[1.12, 0.10], [1.07, 0.14], [1.03, 0.2]].forEach((s) => profile(cv, cx, y0 - 6, len + 12, half, s[0], a('#000000', s[1])));

    // the wheels, just showing beside the arches
    [0.18, 0.8].forEach((t) => [-1, 1].forEach((side) => {
        const wx = cx + side * (HW(t) - 10) - 13, wy = Y(t) - len * 0.06;
        cv.roundRect(wx, wy, 26, len * 0.12, 8, '#07080a');
        cv.roundRect(wx + (side < 0 ? 2 : 14), wy + 6, 10, len * 0.12 - 12, 4, '#1b1e23');
    }));

    // the body: dark metallic paint, darker towards the sides, a soft sheen along the middle (many faint layers)
    profile(cv, cx, y0, len, half, 1, '#181b21');
    for (let i = 1; i <= 14; i++) profile(cv, cx, y0, len, half, 1 - i * 0.065, a('#7d8899', 0.045));
    // the light catching the bonnet and the tailgate (a diagonal streak)
    for (let i = 0; i < 6; i++) {
        const t0 = 0.07 + i * 0.012;
        cv.line(cx - half * 0.55, Y(t0 + 0.16), cx + half * 0.15, Y(t0), 3, a('#ffffff', 0.018));
    }

    // the mirrors at the front of the doors
    [-1, 1].forEach((side) => {
        const t = T.glassEnd + 0.008, ex = cx + side * HW(t);
        cv.quad([[ex - side * 4, Y(t) - 4], [ex + side * 22, Y(t) + 2], [ex + side * 20, Y(t) + 14], [ex - side * 4, Y(t) + 18]], '#20252c');
        cv.line(ex + side * 4, Y(t) + 3, ex + side * 19, Y(t) + 6, 2, '#4a525e');
    });

    // the front: kidney grille, headlights (with their blue accent), the bonnet's two creases
    const gy = Y(0.006), gw = half * 0.27;
    [-1, 1].forEach((side) => {
        cv.roundRect(cx + side * (gw / 2 + 2) - gw / 2, gy, gw, len * 0.038, 8, '#0a0c0f');
        cv.strokeRoundRect(cx + side * (gw / 2 + 2) - gw / 2, gy, gw, len * 0.038, 8, 1.5, '#aab4c0');
        for (let j = 1; j < 4; j++) cv.fillRect(cx + side * (gw / 2 + 2) - gw / 2 + j * gw / 4, gy + 3, 1, len * 0.038 - 6, a('#aab4c0', 0.35));
        // the headlights: slim, angled, inside the body's edge, the blue accent line through them
        const hx = cx + side * (HW(0.04) - 7);
        cv.quad([[hx, Y(0.03)], [hx - side * half * 0.3, Y(0.018)], [hx - side * half * 0.31, Y(0.036)], [hx - side * 3, Y(0.055)]], '#cfd8e4');
        cv.quad([[hx - side * 2, Y(0.034)], [hx - side * half * 0.26, Y(0.024)], [hx - side * half * 0.26, Y(0.03)], [hx - side * 3, Y(0.044)]], '#f4f8ff');
        cv.line(hx - side * half * 0.08, Y(0.041), hx - side * half * 0.27, Y(0.026), 2, '#4d9fff');
        cv.line(cx + side * half * 0.32, Y(0.08), cx + side * half * 0.4, Y(T.hoodEnd - 0.01), 1.5, a('#ffffff', 0.12));
    });
    cv.line(cx, Y(0.06), cx, Y(T.hoodEnd - 0.02), 1, a('#ffffff', 0.06));

    // the windscreen: dark glass narrowing towards the roof, a reflection across it
    const ws = (t, inset) => HW(t) - inset;
    cv.quad([[cx - ws(T.hoodEnd, 18), Y(T.hoodEnd)], [cx + ws(T.hoodEnd, 18), Y(T.hoodEnd)],
        [cx + ws(T.glassEnd, 14), Y(T.glassEnd)], [cx - ws(T.glassEnd, 14), Y(T.glassEnd)]], '#0b1017');
    cv.quad([[cx - ws(T.hoodEnd, 22), Y(T.hoodEnd + 0.004)], [cx + ws(T.hoodEnd, 22), Y(T.hoodEnd + 0.004)],
        [cx + ws(T.hoodEnd, 20), Y(T.hoodEnd + 0.03)], [cx - ws(T.hoodEnd, 20), Y(T.hoodEnd + 0.03)]], a('#9fb4cc', 0.06));
    cv.quad([[cx - ws(T.hoodEnd, 30), Y(T.hoodEnd + 0.012)], [cx - ws(T.hoodEnd, 30) + 40, Y(T.hoodEnd + 0.012)],
        [cx - ws(T.glassEnd, 34) + 70, Y(T.glassEnd - 0.012)], [cx - ws(T.glassEnd, 34) + 30, Y(T.glassEnd - 0.012)]], a('#ffffff', 0.05));

    // the open cabin: the floor between the doors (the doors' tops stay as the body's edge)
    const door = g.door, cab = g.cabin;
    cv.roundRect(cab.x, cab.y, cab.w, cab.h, 14, '#0a0c10');
    // the B-pillars and the doors' split
    [-1, 1].forEach((side) => {
        const bx = side < 0 ? cab.x - door : cab.x + cab.w, by = Y(0.59);
        cv.fillRect(bx, by - 5, door, 10, '#15181d');
        cv.line(bx + (side < 0 ? 3 : door - 3), Y(T.glassEnd + 0.01), bx + (side < 0 ? 3 : door - 3), Y(T.cabinEnd - 0.01), 1, a('#000000', 0.5));
    });

    const C = (fx, ft) => [cab.x + fx * cab.w, Y(ft)];
    // the dash: a wide curved band, the cluster in front of the driver, the centre screen
    cv.roundRect(cab.x + 4, cab.y + 2, cab.w - 8, len * 0.05, 12, '#161a20');
    let p = C(0.2, T.glassEnd + 0.012); cv.roundRect(p[0], p[1], cab.w * 0.26, len * 0.014, 4, '#05070a');
    p = C(0.47, T.glassEnd + 0.008); cv.roundRect(p[0], p[1], cab.w * 0.24, len * 0.012, 4, '#05070a');
    // the steering wheel (left-hand drive)
    p = C(0.3, 0.46);
    cv.arc(p[0], p[1], 15, 21, 0, 360, '#0b0d10');
    cv.arc(p[0], p[1], 16, 20, 0, 360, '#262b33');
    cv.line(p[0] - 16, p[1] + 2, p[0] + 16, p[1] + 2, 4, '#262b33');
    cv.line(p[0], p[1] + 2, p[0], p[1] + 17, 4, '#262b33');
    cv.circle(p[0], p[1] + 2, 6, '#1a1e24');
    // the centre console: from the dash back between the front seats, the gear selector and the controller
    p = C(0.43, 0.425); cv.roundRect(p[0], p[1], cab.w * 0.14, len * 0.2, 10, '#14171c');
    p = C(0.5, 0.52); cv.roundRect(p[0] - 5, p[1] - 9, 10, 18, 4, '#2a3038');
    p = C(0.5, 0.565); cv.circle(p[0], p[1], 7, '#2a3038'); cv.circle(p[0], p[1], 4, '#3a424d');
    // the front seats: cushion, backrest, headrest, bolsters
    [0.3, 0.7].forEach((fx) => {
        const sw = cab.w * 0.25, q = C(fx, 0.475);
        cv.roundRect(q[0] - sw / 2, q[1], sw, len * 0.09, 14, '#1b1f26');
        cv.roundRect(q[0] - sw / 2 + 6, q[1] + 8, sw - 12, len * 0.06, 10, '#22272f');
        cv.roundRect(q[0] - sw / 2, q[1] + len * 0.085, sw, len * 0.035, 10, '#181c22');
        cv.roundRect(q[0] - sw * 0.22, q[1] + len * 0.115, sw * 0.44, len * 0.02, 6, '#20252c');
    });
    // the rear bench with three headrests
    p = C(0.12, 0.655);
    cv.roundRect(p[0], p[1], cab.w * 0.76, len * 0.085, 16, '#1b1f26');
    cv.roundRect(p[0] + 8, p[1] + 8, cab.w * 0.76 - 16, len * 0.05, 12, '#22272f');
    [0.27, 0.5, 0.73].forEach((fx) => { const q = C(fx, 0.758); cv.roundRect(q[0] - cab.w * 0.07, q[1], cab.w * 0.14, len * 0.018, 6, '#20252c'); });

    // the rear window, the tailgate, the tail lights
    cv.quad([[cx - ws(T.cabinEnd, 20), Y(T.cabinEnd)], [cx + ws(T.cabinEnd, 20), Y(T.cabinEnd)],
        [cx + ws(T.rearGlassEnd, 26), Y(T.rearGlassEnd)], [cx - ws(T.rearGlassEnd, 26), Y(T.rearGlassEnd)]], '#0e141c');
    cv.line(cx - ws(T.rearGlassEnd, 30), Y(T.rearGlassEnd + 0.012), cx + ws(T.rearGlassEnd, 30), Y(T.rearGlassEnd + 0.012), 1.5, a('#ffffff', 0.08));
    [-1, 1].forEach((side) => {
        const tx = cx + side * (HW(0.965) - 4);
        cv.quad([[tx - side * 2, Y(0.94)], [tx - side * half * 0.34, Y(0.975)], [tx - side * half * 0.34, Y(0.99)], [tx - side * 3, Y(0.975)]], '#b3141c');
        cv.line(tx - side * 4, Y(0.95), tx - side * half * 0.3, Y(0.98), 2, '#ff4040');
    });
    // the doors' handles (small dark slots on the body's edge)
    [0.5, 0.68].forEach((t) => [-1, 1].forEach((side) => cv.roundRect(cx + side * (HW(t) - 7) - 2, Y(t), 4, 12, 2, '#14171c')));

    return g;
}

module.exports = { drawCar, drawGlow, carGeom, halfAt };
