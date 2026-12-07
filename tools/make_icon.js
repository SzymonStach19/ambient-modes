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

// the ring: every hue round it (canvas arcs: degrees clockwise from 12 o'clock): a solid band of one width all round
// (so no colour looks thinner), a soft glow the same on every side, a thin light line along the band's middle
const cx = 70, cy = 70, r = 34, n = 90, step = 360 / n;
const hueAt = (i) => S.hsv((i * step + 330) % 360, 0.9, 1);
[[14, 0.05], [10, 0.08], [7, 0.12]].forEach((g) => {
    for (let i = 0; i < n; i++) cv.arc(cx, cy, r - g[0], r + g[0], i * step, (i + 1) * step, hx(hueAt(i), g[1]));
});
for (let i = 0; i < n; i++) cv.arc(cx, cy, r - 4.5, r + 4.5, i * step, (i + 1) * step + 0.6, S.hex(hueAt(i)));
for (let i = 0; i < n; i++) cv.arc(cx, cy, r - 1, r + 1, i * step, (i + 1) * step + 0.6, hx(S.mix(hueAt(i), [255, 255, 255], 0.65), 0.9));
fs.writeFileSync(process.argv[2], cv.png());
