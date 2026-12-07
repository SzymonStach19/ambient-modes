'use strict';
// The centre screen as PNGs, without the car: node tools/preview.js [out folder]  (docs/ by default)
const R = require('./kitpath');
const fs = require('fs'), path = require('path');
const { Canvas } = require(path.join(R, 'kit', 'runtime', 'canvas'));
const P = require(path.join(R, 'apps', 'szs_ambient', 'pages'));
const L = require(path.join(R, 'apps', 'szs_ambient', 'looks'));
const D = require(path.join(R, 'apps', 'szs_ambient', 'drive'));
const { sample } = require(path.join(R, 'apps', 'szs_ambient', 'lin'));
const out = process.argv[2] || path.join(R, 'docs');
const noop = () => {};
const act = new Proxy({}, { get: () => noop });
const set = L.defaultSet();
set.base.zones.footwell = { rgb: [255, 255, 255], bright: 60 };
set.modes.sportplus = { color: { rgb: [255, 0, 0], bright: 100 }, zones: {}, anim: 'cycle', speed: 2,
    colors: [{ rgb: [255, 0, 0], bright: 100 }, { rgb: [255, 80, 0], bright: 100 }, { rgb: [255, 230, 0], bright: 100 }] };
const base = { act, set, mode: 'hybrid', modes: D.KIND_MODES.phev, lights: sample(), lightsFrom: 'car', profile: { id: 'u1', name: 'Szymon', guest: false },
    perProfile: true, key: 'u1', names: [{ key: 'u1', name: 'Szymon', color: set.base.color }, { key: 'u2', name: 'Ania', color: { rgb: [255, 40, 170], bright: 80 } }],
    badge: { text: 'HYBRID', color: '#4d9fff' }, t: 3500 };
set.base.zones['dash:lower'] = { rgb: [255, 160, 0], bright: 70 };
set.presets = [{ name: 'Zestaw 1', look: JSON.parse(JSON.stringify(set.base)) }, { name: 'Zestaw 2', look: set.modes.sportplus },
    { name: 'Zestaw 3', look: { color: { rgb: [0, 255, 190], bright: 80 }, zones: { roof: { rgb: [120, 40, 255], bright: 90 } }, lights: {}, anim: 'breathing', colors: [], speed: 1 } }];
const shots = [
    ['1-wyglad', 0, { edit: 'base', zone: 'footwell', part: 'all', own: true, look: set.base, picking: set.base.zones.footwell, hue: 0 }],
    ['2-przenikanie', 0, { edit: 'sportplus', zone: 'all', part: 'all', look: set.modes.sportplus, picking: set.modes.sportplus.color, hue: 0 }],
    ['3-tryby', 2, { edit: 'base', zone: 'all', look: set.base, picking: set.base.color, hue: 228 }],
    ['4-profil', 3, { edit: 'base', zone: 'all', look: set.base, picking: set.base.color, hue: 228 }],
    ['5-zestawy', 1, { edit: 'base', zone: 'all', look: set.base, picking: set.base.color, hue: 228 }],
    ['6-listwa', 0, { edit: 'base', zone: 'light:1.8', part: 'all', look: set.base, picking: set.base.color, hue: 228 }],
];
shots.forEach((s) => {
    const cv = new Canvas(1600, 520);
    cv.own = true; cv.target = () => cv;
    const m = Object.assign({}, base, s[2]);
    m.cabinLook = s[1] === 0 ? m.look : L.lookFor(set, m.mode); m.cabinZone = s[1] === 0 ? m.zone : 'all'; m.cabinPart = s[1] === 0 ? m.part : 'all'; m.cabinPick = s[1] === 0; m.tab = s[1];
    P.draw(s[1], cv, { accent: '#4d9fff', text: '#ffffff' }, m);
    fs.writeFileSync(path.join(out, s[0] + '.png'), cv.png());
});
console.log('written to ' + out);
