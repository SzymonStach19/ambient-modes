'use strict';
// The Store icon (140 x 140): a door's light line seen in the dark, flowing from red through amber to BMW blue, on a
// transparent background (the HMI's focus highlight shows around it). node tools/make_icon.js apps/szs_ambient/icon.png
const R = require('./kitpath');
const fs = require('fs'), path = require('path');
const { Canvas } = require(path.join(R, 'kit', 'runtime', 'canvas'));
const S = require(path.join(R, 'apps', 'szs_ambient', 'scenes'));
const cv = new Canvas(140, 140);
const cols = [[255, 0, 0], [255, 120, 0], [255, 220, 0], [0, 70, 255]];
const at = (f) => { const p = f * (cols.length - 1), i = Math.min(cols.length - 2, Math.floor(p)); return S.mix(cols[i], cols[i + 1], p - i); };
// two sweeping light lines (dash and door), each glowing
[[22, 52], [56, 38]].forEach((ln) => {
    const y0 = ln[0], r = ln[1];
    for (let i = 0; i < 40; i++) {
        const f = i / 39, a0 = -66 + f * 132, a1 = a0 + 132 / 39 + 0.6, c = S.hex(at(f));
        cv.arc(70, y0 + r, r - 7, r + 7, a0, a1, c + '40');
        cv.arc(70, y0 + r, r - 2, r + 2, a0, a1, c);
    }
});
cv.roundRect(28, 112, 84, 6, 3, '#2c3440');
['#81c4ff', '#2c5fa8', '#e7222e'].forEach((c, i) => cv.roundRect(46 + i * 17, 124, 14, 5, 2, c));
fs.writeFileSync(process.argv[2], cv.png());
