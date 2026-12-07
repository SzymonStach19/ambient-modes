'use strict';
// The Store icon (140 x 140): a dark tile with a glowing ring of colour, the way an ambient light shows any colour. node tools/make_icon.js apps/szs_ambient/icon.png
const R = require('./kitpath');
const fs = require('fs'), path = require('path');
const { Canvas } = require(path.join(R, 'kit', 'runtime', 'canvas'));
const S = require(path.join(R, 'apps', 'szs_ambient', 'scenes'));
const N = 140, cv = new Canvas(N, N);
const hx = (rgb, a) => S.hex(rgb) + ('0' + Math.round(a * 255).toString(16)).slice(-2);

// the tile: a rounded square, darker at the top, a faint rim
const T = 6, TW = N - 2 * T, RAD = 30;
for (let y = 0; y < TW; y++) {
    const c = S.mix([10, 13, 20], [22, 27, 38], y / TW);
    const dy = y < RAD ? RAD - y : y > TW - RAD ? y - (TW - RAD) : 0, inset = dy ? RAD - Math.sqrt(RAD * RAD - dy * dy) : 0;
    cv.fillRect(T + inset, T + y, TW - 2 * inset, 1, S.hex(c));
}
cv.strokeRoundRect(T + 0.5, T + 0.5, TW - 1, TW - 1, RAD, 1.2, '#ffffff1c');

// the ring: every hue round it (canvas arcs: degrees clockwise from 12 o'clock), glowing out and in
const cx = 70, cy = 70, r = 34, n = 72;
[[13, 0.06], [9, 0.12], [6, 0.25], [4, 0.6], [2.6, 1]].forEach((g) => {
    for (let i = 0; i < n; i++) {
        const a0 = i * 360 / n, c = S.hsv((a0 + 330) % 360, 0.95, 1);
        cv.arc(cx, cy, r - g[0], r + g[0], a0, a0 + 360 / n + (g[1] >= 0.6 ? 0.8 : 0), hx(c, g[1]));
    }
});
// its white-hot core
for (let i = 0; i < n; i++) {
    const a0 = i * 360 / n, c = S.mix(S.hsv((a0 + 330) % 360, 0.95, 1), [255, 255, 255], 0.6);
    cv.arc(cx, cy, r - 0.8, r + 0.8, a0, a0 + 360 / n + 0.8, hx(c, 0.95));
}
fs.writeFileSync(process.argv[2], cv.png());
