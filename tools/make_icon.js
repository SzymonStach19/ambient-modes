'use strict';
// The Store icon (140 x 140): a dark cabin tile with two ambient light lines sweeping across it like a dash and a door
// line at night, glowing from red through amber and magenta to blue, their glow reflected below; the M colours in the
// corner. node tools/make_icon.js apps/szs_ambient/icon.png
const R = require('./kitpath');
const fs = require('fs'), path = require('path');
const { Canvas } = require(path.join(R, 'kit', 'runtime', 'canvas'));
const S = require(path.join(R, 'apps', 'szs_ambient', 'scenes'));
const N = 140, cv = new Canvas(N, N);
const cols = [[255, 45, 45], [255, 150, 0], [255, 50, 190], [70, 90, 255], [0, 210, 255]];
const at = (f) => { const p = Math.max(0, Math.min(1, f)) * (cols.length - 1), i = Math.min(cols.length - 2, Math.floor(p)); return S.mix(cols[i], cols[i + 1], p - i); };
const hx = (rgb, a) => S.hex(rgb) + ('0' + Math.round(a * 255).toString(16)).slice(-2);

// the tile: a rounded square, darker at the top, a faint rim
const T = 6, TW = N - 2 * T, RAD = 30;
for (let y = 0; y < TW; y++) {
    const f = y / TW, c = S.mix([10, 13, 20], [22, 27, 38], f);
    // the corners: the row's inset from the rounded square
    const dy = y < RAD ? RAD - y : y > TW - RAD ? y - (TW - RAD) : 0, inset = dy ? RAD - Math.sqrt(RAD * RAD - dy * dy) : 0;
    cv.fillRect(T + inset, T + y, TW - 2 * inset, 1, S.hex(c));
}
cv.strokeRoundRect(T + 0.5, T + 0.5, TW - 1, TW - 1, RAD, 1.2, '#ffffff1c');

// a light line: a shallow curve from left to right, y(x) = y0 + sag * (2u - 1)^2, its colour along it, glowing
function line(y0, sag, w, x0, x1) {
    const pts = [];
    for (let i = 0; i <= 60; i++) { const u = i / 60, x = x0 + (x1 - x0) * u; pts.push([x, y0 - sag + sag * Math.pow(2 * u - 1, 2), u]); }
    // the glow, wide and faint to narrow and bright, then the white-hot core
    [[w * 5.5, 0.05], [w * 3.6, 0.09], [w * 2.2, 0.18], [w * 1.3, 0.45], [w, 1]].forEach((g) => {
        for (let i = 0; i < pts.length - 1; i++) cv.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], g[0], hx(at(pts[i][2]), g[1]));
    });
    for (let i = 0; i < pts.length - 1; i++) cv.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], Math.max(1, w * 0.35), hx(S.mix(at(pts[i][2]), [255, 255, 255], 0.55), 0.9));
    return pts;
}
// the dash line high and wide, the door line lower and shorter
line(56, 9, 5, 20, 120);
const door = line(86, -6, 4, 30, 110);
// the glow on the trim below the door line
for (let i = 0; i < door.length - 1; i += 2) cv.circle(door[i][0], door[i][1] + 12, 10, hx(at(door[i][2]), 0.05));

// the M colours, small, bottom right
['#81c4ff', '#2c5fa8', '#e7222e'].forEach((c, i) => {
    const x = 84 + i * 11;
    cv.quad([[x + 4, 110], [x + 10, 110], [x + 6, 120], [x, 120]], c);
});
fs.writeFileSync(process.argv[2], cv.png());
