'use strict';
/**
 * icons.js - the pictures that stand in for words on the screen, drawn with what the GPU recorder has (line, circle,
 * arc, quad, roundRect, strokeRoundRect, fillRect: no paths, no convex). Each draws into the box (x, y, s, s) in
 * colour c. Pure, Node 8.
 *
 *   I.<name>(cv, x, y, s, c)          names: one, modes, home, link, undo, line, glow, both, solid, breathe, cycle,
 *                                     chevrons (n), car, sunSmall, sunBig, trash, plus, bookmark, person, people, bulb,
 *                                     check
 *   I.cabin(cv, x, y, w, h, paintOf)  the cabin from above as a small map: paintOf(zone) -> colour hex | null (dim)
 */
const DIM = '#3a4250';

function stroke(s) { return Math.max(2, Math.round(s * 0.085)); }

const I = {
    /** one colour always: a single lit dot in a ring */
    one(cv, x, y, s, c) {
        cv.arc(x + s / 2, y + s / 2, s * 0.36, s * 0.36 + stroke(s), 0, 360, c);
        cv.circle(x + s / 2, y + s / 2, s * 0.2, c);
    },
    /** by driving mode: a gauge with its needle */
    modes(cv, x, y, s, c) {
        const cx = x + s / 2, cy = y + s * 0.6, r = s * 0.42, w = stroke(s);
        cv.arc(cx, cy, r - w, r, -120, 120, c);
        [-90, -45, 0, 45, 90].forEach((a) => {
            const t = (a - 90) * Math.PI / 180;
            cv.line(cx + Math.cos(t) * (r - w * 2.4), cy + Math.sin(t) * (r - w * 2.4), cx + Math.cos(t) * (r - w * 1.4), cy + Math.sin(t) * (r - w * 1.4), w * 0.6, c);
        });
        cv.line(cx, cy, cx + r * 0.55, cy - r * 0.45, w, c);
        cv.circle(cx, cy, w * 1.1, c);
    },
    /** everyday: a house */
    home(cv, x, y, s, c) {
        const w = stroke(s);
        cv.line(x + s * 0.14, y + s * 0.5, x + s * 0.5, y + s * 0.16, w, c);
        cv.line(x + s * 0.5, y + s * 0.16, x + s * 0.86, y + s * 0.5, w, c);
        cv.strokeRoundRect(x + s * 0.26, y + s * 0.44, s * 0.48, s * 0.4, 3, w, c);
        cv.fillRect(x + s * 0.44, y + s * 0.62, s * 0.12, s * 0.22, c);
    },
    /** goes with everyday (no look of its own): two chain links */
    link(cv, x, y, s, c) {
        const w = stroke(s);
        cv.strokeRoundRect(x + s * 0.1, y + s * 0.34, s * 0.46, s * 0.32, s * 0.16, w, c);
        cv.strokeRoundRect(x + s * 0.44, y + s * 0.34, s * 0.46, s * 0.32, s * 0.16, w, c);
    },
    /** back to what it was (its own taken away): a round arrow */
    undo(cv, x, y, s, c) {
        const cx = x + s / 2, cy = y + s / 2, r = s * 0.32, w = stroke(s);
        cv.arc(cx, cy, r - w / 2, r + w / 2, 300, 600, c);
        // the arrow's head at the arc's start (300 degrees: up and left)
        const t = (300 - 90) * Math.PI / 180, hx = cx + Math.cos(t) * r, hy = cy + Math.sin(t) * r;
        cv.quad([[hx - s * 0.16, hy - s * 0.02], [hx + s * 0.06, hy - s * 0.14], [hx + s * 0.04, hy + s * 0.1], [hx - s * 0.16, hy - s * 0.02]], c);
    },
    /** the lines (upper lights): a long strip */
    line(cv, x, y, s, c) {
        cv.roundRect(x + s * 0.1, y + s * 0.42, s * 0.8, s * 0.16, s * 0.08, c);
    },
    /** the lit trim (lower lights): dots glowing */
    glow(cv, x, y, s, c) {
        [0.24, 0.5, 0.76].forEach((f) => { cv.circle(x + s * f, y + s * 0.55, s * 0.14, c + '40'); cv.circle(x + s * f, y + s * 0.55, s * 0.07, c); });
    },
    /** both: a strip over dots */
    both(cv, x, y, s, c) {
        cv.roundRect(x + s * 0.1, y + s * 0.26, s * 0.8, s * 0.13, s * 0.06, c);
        [0.24, 0.5, 0.76].forEach((f) => { cv.circle(x + s * f, y + s * 0.66, s * 0.12, c + '40'); cv.circle(x + s * f, y + s * 0.66, s * 0.06, c); });
    },
    /** still: a flat bar */
    solid(cv, x, y, s, c) {
        cv.roundRect(x + s * 0.12, y + s * 0.4, s * 0.76, s * 0.2, s * 0.1, c);
    },
    /** breathing: a soft wave */
    breathe(cv, x, y, s, c) {
        const w = stroke(s), n = 16;
        for (let i = 0; i < n; i++) {
            const f0 = i / n, f1 = (i + 1) / n;
            const y0 = y + s * (0.5 - 0.22 * Math.sin(f0 * 2 * Math.PI)), y1 = y + s * (0.5 - 0.22 * Math.sin(f1 * 2 * Math.PI));
            cv.line(x + s * (0.1 + 0.8 * f0), y0, x + s * (0.1 + 0.8 * f1), y1, w, c);
        }
    },
    /** cycling through colours: three colours round a circle (cs: three hex colours, or c for all) */
    cycle(cv, x, y, s, c, cs) {
        const cx = x + s / 2, cy = y + s / 2, r = s * 0.3, w = stroke(s);
        const col = cs || [c, c, c];
        [0, 120, 240].forEach((a, i) => {
            cv.arc(cx, cy, r - w / 2, r + w / 2, a + 25, a + 95, col[i]);
            const t = (a - 90) * Math.PI / 180;
            cv.circle(cx + Math.cos(t) * r, cy + Math.sin(t) * r, s * 0.1, col[i]);
        });
    },
    /** speed: n chevrons */
    chevrons(cv, x, y, s, c, n) {
        const w = stroke(s), k = n || 1, step = s * 0.18, x0 = x + s / 2 - (k - 1) * step / 2 - s * 0.08;
        for (let i = 0; i < k; i++) {
            const cx = x0 + i * step;
            cv.line(cx, y + s * 0.3, cx + s * 0.16, y + s * 0.5, w, c);
            cv.line(cx + s * 0.16, y + s * 0.5, cx, y + s * 0.7, w, c);
        }
    },
    /** the car's own colour: the car seen from the side */
    car(cv, x, y, s, c) {
        const w = stroke(s);
        cv.strokeRoundRect(x + s * 0.08, y + s * 0.44, s * 0.84, s * 0.22, s * 0.08, w, c);
        cv.line(x + s * 0.26, y + s * 0.44, x + s * 0.36, y + s * 0.28, w, c);
        cv.line(x + s * 0.36, y + s * 0.28, x + s * 0.64, y + s * 0.28, w, c);
        cv.line(x + s * 0.64, y + s * 0.28, x + s * 0.76, y + s * 0.44, w, c);
        cv.circle(x + s * 0.28, y + s * 0.68, s * 0.09, c);
        cv.circle(x + s * 0.72, y + s * 0.68, s * 0.09, c);
    },
    /** dimmer / brighter: a small and a big sun */
    sunSmall(cv, x, y, s, c) { sun(cv, x, y, s, c, 0.13, 0.26); },
    sunBig(cv, x, y, s, c) { sun(cv, x, y, s, c, 0.2, 0.4); },
    /** delete: a bin */
    trash(cv, x, y, s, c) {
        const w = stroke(s);
        cv.line(x + s * 0.2, y + s * 0.28, x + s * 0.8, y + s * 0.28, w, c);
        cv.fillRect(x + s * 0.4, y + s * 0.18, s * 0.2, w, c);
        cv.strokeRoundRect(x + s * 0.28, y + s * 0.32, s * 0.44, s * 0.48, 3, w, c);
        cv.line(x + s * 0.43, y + s * 0.42, x + s * 0.43, y + s * 0.7, w * 0.7, c);
        cv.line(x + s * 0.57, y + s * 0.42, x + s * 0.57, y + s * 0.7, w * 0.7, c);
    },
    plus(cv, x, y, s, c) {
        const w = stroke(s) * 1.3;
        cv.line(x + s * 0.5, y + s * 0.2, x + s * 0.5, y + s * 0.8, w, c);
        cv.line(x + s * 0.2, y + s * 0.5, x + s * 0.8, y + s * 0.5, w, c);
    },
    /** saved looks: a bookmark */
    /** a lightning bolt (POWER) */
    bolt(cv, x, y, s, c) {
        const P = (a, b) => [x + s * a, y + s * b];
        cv.quad([P(0.64, 0.04), P(0.2, 0.58), P(0.5, 0.58), P(0.56, 0.42)], c);
        cv.quad([P(0.56, 0.42), P(0.5, 0.58), P(0.36, 0.96), P(0.8, 0.42)], c);
    },
    bookmark(cv, x, y, s, c) {
        cv.quad([[x + s * 0.28, y + s * 0.14], [x + s * 0.5, y + s * 0.14], [x + s * 0.5, y + s * 0.66], [x + s * 0.28, y + s * 0.86]], c);
        cv.quad([[x + s * 0.5, y + s * 0.14], [x + s * 0.72, y + s * 0.14], [x + s * 0.72, y + s * 0.86], [x + s * 0.5, y + s * 0.66]], c);
    },
    /** one driver */
    person(cv, x, y, s, c) {
        cv.circle(x + s * 0.5, y + s * 0.32, s * 0.15, c);
        cv.roundRect(x + s * 0.24, y + s * 0.52, s * 0.52, s * 0.32, s * 0.16, c);
    },
    /** every driver */
    people(cv, x, y, s, c) {
        cv.circle(x + s * 0.34, y + s * 0.34, s * 0.12, c);
        cv.roundRect(x + s * 0.14, y + s * 0.5, s * 0.4, s * 0.28, s * 0.14, c);
        cv.circle(x + s * 0.66, y + s * 0.34, s * 0.12, c);
        cv.roundRect(x + s * 0.46, y + s * 0.5, s * 0.4, s * 0.28, s * 0.14, c);
    },
    /** the light itself: a bulb */
    bulb(cv, x, y, s, c) {
        cv.circle(x + s * 0.5, y + s * 0.4, s * 0.24, c);
        cv.roundRect(x + s * 0.38, y + s * 0.6, s * 0.24, s * 0.12, 2, c);
        cv.roundRect(x + s * 0.41, y + s * 0.75, s * 0.18, s * 0.07, 2, c);
    },
    check(cv, x, y, s, c) {
        const w = stroke(s) * 1.3;
        cv.line(x + s * 0.2, y + s * 0.52, x + s * 0.42, y + s * 0.72, w, c);
        cv.line(x + s * 0.42, y + s * 0.72, x + s * 0.8, y + s * 0.3, w, c);
    },
};

function sun(cv, x, y, s, c, r, rays) {
    const cx = x + s / 2, cy = y + s / 2, w = stroke(s);
    cv.circle(cx, cy, s * r, c);
    for (let a = 0; a < 360; a += 45) {
        const t = a * Math.PI / 180;
        cv.line(cx + Math.cos(t) * s * (r + 0.07), cy + Math.sin(t) * s * (r + 0.07), cx + Math.cos(t) * s * rays * 1.05, cy + Math.sin(t) * s * rays * 1.05, w * 0.8, c);
    }
}

/**
 * The cabin from above, front up, as a small map of its zones: the dash across the front, the front and rear doors
 * on both sides, the console in the middle, the footwells, the roof's frame. paintOf(zone) -> hex | null (dim).
 */
I.cabin = function (cv, x, y, w, h, paintOf) {
    const col = (z) => paintOf(z) || DIM;
    cv.strokeRoundRect(x, y, w, h, Math.min(w, h) * 0.26, 2, '#4a5363');
    const R = (fx, fy, fw, fh, z, r) => cv.roundRect(x + fx * w, y + fy * h, fw * w, fh * h, r == null ? 3 : r, col(z));
    const roof = paintOf('roof');
    cv.strokeRoundRect(x + 0.24 * w, y + 0.34 * h, 0.52 * w, 0.36 * h, 5, roof ? 3 : 2, roof || DIM);
    R(0.16, 0.12, 0.68, 0.07, 'dash');
    R(0.05, 0.24, 0.09, 0.3, 'front'); R(0.86, 0.24, 0.09, 0.3, 'front');
    R(0.05, 0.57, 0.09, 0.27, 'rear'); R(0.86, 0.57, 0.09, 0.27, 'rear');
    R(0.44, 0.24, 0.12, 0.36, 'console');
    [[0.22, 0.25], [0.66, 0.25], [0.22, 0.64], [0.66, 0.64]].forEach((p) => R(p[0], p[1], 0.12, 0.08, 'footwell', 2));
};

I.DIM = DIM;
module.exports = I;
