'use strict';
/**
 * cartop.js - the X5's cabin seen from straight above, the roof taken off: the base of the windscreen, the dash with
 * the cluster and the centre screen, the steering wheel, the centre console, the four doors with their trim, the
 * front seats, the rear bench and the boot edge. No body around it: the cabin fills the box, so the lights are as
 * big and as far apart as they can be. Pure drawing on kit/canvas (quads, rects, arcs: what the GPU recorder has).
 *
 *   const g = drawCar(cv, { x, y, w, h })      the cabin (cache it: G.layer), -> carGeom(box)
 *   drawGlow(cv, g, { rgb, bright })            the ambient light's faint wash over the trim
 *   carGeom(box).at(fx, fy) -> [x, y] on the screen for a light place (lin.js: fx 0 driver side .. 1 passenger
 *                       side, fy 0 windscreen .. 1 boot)
 *   g.cabin -> { x, y, w, h }   the floor between the doors        g.door: the doors' trim width
 */
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const hex2 = (x) => ('0' + Math.max(0, Math.min(255, Math.round(x))).toString(16)).slice(-2);
const a = (hex, k) => hex + hex2(k * 255);

/* the light places' fy that the box spans (lin.js: the dash at .15, the light blades at .86) */
const FY0 = 0.07, FY1 = 0.93;

function carGeom(box) {
    const door = Math.round(box.w * 0.1);
    const Y = (fy) => box.y + (clamp01(fy) - FY0) / (FY1 - FY0) * box.h;
    const X = (fx) => box.x + clamp01(fx) * box.w;
    const cabin = { x: box.x + door, y: box.y, w: box.w - 2 * door, h: box.h };
    return { at: (fx, fy) => [X(fx), Y(fy)], X, Y, cabin, door, box };
}

/** The light's wash on the trim, strongest along the doors (drawn over the cached cabin each frame). */
function drawGlow(cv, g, glow) {
    if (!glow) return;
    const b = g.box, c = '#' + glow.rgb.map(hex2).join(''), k = 0.06 + 0.12 * clamp01(glow.bright / 100);
    cv.roundRect(b.x, b.y, b.w, b.h, 22, a(c, k * 0.25));
    cv.roundRect(b.x + 2, b.y + 16, g.door - 2, b.h - 32, 8, a(c, k));
    cv.roundRect(b.x + b.w - g.door, b.y + 16, g.door - 2, b.h - 32, 8, a(c, k));
}

/** The cabin itself (no light): drawn once into a cached layer. -> carGeom(box) */
function drawCar(cv, box) {
    const g = carGeom(box), X = g.X, Y = g.Y, d = g.door, b = box, W = b.w;
    const P = (fx, fy) => [X(fx), Y(fy)];

    // the shell: the cabin's outline, the doors' trim on both sides
    cv.roundRect(b.x - 4, b.y - 4, W + 8, b.h + 8, 26, '#05060a');
    cv.roundRect(b.x, b.y, W, b.h, 22, '#0c0e13');
    cv.strokeRoundRect(b.x, b.y, W, b.h, 22, 1.5, '#2a2f38');
    [0, 1].forEach((side) => {
        const x = side ? b.x + W - d : b.x;
        cv.roundRect(x, b.y + 8, d, b.h - 16, 10, '#171a20');
        // the armrests and the door pockets, front and rear
        [[0.27, 0.42], [0.57, 0.71]].forEach((r) => {
            const ax = side ? x + 2 : x + d * 0.35;
            cv.roundRect(ax, Y(r[0]), d * 0.63, Y(r[1]) - Y(r[0]), 6, '#1f232a');
            cv.roundRect(ax + 3, Y(r[1] - 0.03), d * 0.63 - 6, Y(r[1]) - Y(r[1] - 0.03) - 3, 4, '#101216');
        });
        // the split between the front and the rear door, at the B-pillar
        cv.fillRect(x, Y(0.5) - 4, d, 8, '#22262d');
    });

    // the windscreen's base above the dash, the rear window's base behind the boot
    cv.quad([[b.x + 18, b.y + 4], [b.x + W - 18, b.y + 4], [b.x + W - d, Y(0.11)], [b.x + d, Y(0.11)]], '#0a1018');
    cv.quad([[b.x + 40, b.y + 8], [b.x + 90, b.y + 8], [b.x + 70, Y(0.105)], [b.x + 30, Y(0.105)]], a('#ffffff', 0.04));
    cv.quad([[b.x + d, Y(0.885)], [b.x + W - d, Y(0.885)], [b.x + W - 18, b.y + b.h - 4], [b.x + 18, b.y + b.h - 4]], '#0a1018');

    // the dash: a band across, the cluster in front of the driver, the centre screen, the vents
    let p = P(0.1, 0.11); cv.roundRect(p[0], p[1], W * 0.8, Y(0.2) - Y(0.11), 10, '#181b22');
    p = P(0.17, 0.125); cv.roundRect(p[0], p[1], W * 0.24, Y(0.145) - Y(0.125), 4, '#04060a');
    p = P(0.43, 0.118); cv.roundRect(p[0], p[1], W * 0.22, Y(0.14) - Y(0.118), 4, '#04060a');
    [0.45, 0.55].forEach((fx) => { const q = P(fx, 0.168); cv.roundRect(q[0] - 9, q[1], 18, 7, 3, '#0e1014'); });

    // the steering wheel (left-hand drive)
    p = P(0.29, 0.25);
    const r = W * 0.085;
    cv.arc(p[0], p[1], r - 3, r + 3, 0, 360, '#08090c');
    cv.arc(p[0], p[1], r - 2, r + 2, 0, 360, '#2a2f38');
    cv.line(p[0] - r, p[1] + 2, p[0] + r, p[1] + 2, 4, '#2a2f38');
    cv.line(p[0], p[1] + 2, p[0], p[1] + r, 4, '#2a2f38');
    cv.circle(p[0], p[1] + 2, r * 0.35, '#1c2027');

    // the centre console: from the dash back between the front seats, the gear selector, the controller, the cupholders
    p = P(0.415, 0.2); cv.roundRect(p[0], p[1], W * 0.17, Y(0.56) - Y(0.2), 10, '#14171c');
    p = P(0.5, 0.32); cv.roundRect(p[0] - 6, p[1] - 10, 12, 22, 5, '#2b3139');
    p = P(0.5, 0.41); cv.circle(p[0], p[1], 9, '#2b3139'); cv.circle(p[0], p[1], 5, '#3c4450');
    p = P(0.5, 0.48); cv.circle(p[0] - 9, p[1], 6, '#0b0d10'); cv.circle(p[0] + 9, p[1], 6, '#0b0d10');

    // the front seats: cushion, backrest, headrest, bolsters
    [0.27, 0.73].forEach((fx) => {
        const sw = W * 0.24, q = P(fx, 0.3);
        cv.roundRect(q[0] - sw / 2, q[1], sw, Y(0.42) - Y(0.3), 14, '#1c2028');
        cv.roundRect(q[0] - sw / 2 + 7, q[1] + 8, sw - 14, Y(0.4) - Y(0.3) - 12, 10, '#242932');
        cv.roundRect(q[0] - sw / 2, Y(0.42), sw, Y(0.48) - Y(0.42), 10, '#191c23');
        cv.roundRect(q[0] - sw * 0.22, Y(0.485), sw * 0.44, Y(0.51) - Y(0.485), 6, '#22262e');
    });

    // the rear bench: cushion, backrest, three headrests
    p = P(0.12, 0.6);
    cv.roundRect(p[0], p[1], W * 0.76, Y(0.72) - Y(0.6), 16, '#1c2028');
    cv.roundRect(p[0] + 8, p[1] + 8, W * 0.76 - 16, Y(0.7) - Y(0.6) - 12, 12, '#242932');
    cv.roundRect(p[0], Y(0.72), W * 0.76, Y(0.77) - Y(0.72), 10, '#191c23');
    [0.27, 0.5, 0.73].forEach((fx) => { const q = P(fx, 0.775); cv.roundRect(q[0] - W * 0.065, q[1], W * 0.13, Y(0.8) - Y(0.775), 6, '#22262e'); });

    // the boot: its floor and edge
    p = P(0.1, 0.81); cv.roundRect(p[0], p[1], W * 0.8, Y(0.88) - Y(0.81), 8, '#101318');
    cv.line(X(0.12), Y(0.88), X(0.88), Y(0.88), 1.5, '#2a2f38');

    return g;
}

module.exports = { drawCar, drawGlow, carGeom };
