'use strict';
// The centre screen as PNGs, without the car: node tools/preview.js [out folder]  (docs/ by default)
const R = require('./kitpath');
const fs = require('fs'), path = require('path');
const { Canvas } = require(path.join(R, 'kit', 'runtime', 'canvas'));
const P = require(path.join(R, 'apps', 'szs_ambient', 'pages'));
const L = require(path.join(R, 'apps', 'szs_ambient', 'looks'));
const D = require(path.join(R, 'apps', 'szs_ambient', 'drive'));
const Z = require(path.join(R, 'apps', 'szs_ambient', 'zones'));
const S = require(path.join(R, 'apps', 'szs_ambient', 'scenes'));
const { sample } = require(path.join(R, 'apps', 'szs_ambient', 'lin'));
const out = process.argv[2] || path.join(R, 'docs');
const noop = () => {};
const act = new Proxy({}, { get: () => noop });
const RED = { rgb: [255, 0, 0], bright: 100 }, ORA = { rgb: [255, 128, 0], bright: 100 }, YEL = { rgb: [255, 255, 0], bright: 100 };
const set = L.defaultSet();
set.base.zones.footwell = { rgb: [255, 255, 255], bright: 60, anim: 'solid', speed: 2 };
// everyday: the dash still blue, the doors flow red - orange - yellow
set.base.zones.front = { rgb: [255, 0, 0], bright: 100, anim: 'cycle', colors: [RED, ORA, YEL], speed: 2 };
set.base.zones.rear = { rgb: [255, 0, 0], bright: 100, anim: 'cycle', colors: [RED, ORA, YEL], speed: 2 };
set.modes.sportplus = { color: RED, zones: {}, lights: {}, anim: 'cycle', speed: 2, colors: [RED, ORA, YEL] };
set.presets = [{ name: 'Zestaw 1', look: JSON.parse(JSON.stringify(set.base)) }, { name: 'Zestaw 2', look: set.modes.sportplus },
    { name: 'Zestaw 3', look: { color: { rgb: [0, 255, 190], bright: 80 }, zones: { roof: { rgb: [120, 40, 255], bright: 90 } }, lights: {}, anim: 'breathing', colors: [], speed: 1 } }];
const base = { act, set, mode: 'hybrid', modes: D.KIND_MODES.phev, lights: sample(), lightsFrom: 'car', profile: { id: 'u1', name: 'Szymon', guest: false },
    perProfile: true, key: 'u1', names: [{ key: 'u1', name: 'Szymon', color: set.base.color }, { key: 'u2', name: 'Ania', color: { rgb: [255, 40, 170], bright: 80 } }],
    badge: { text: 'HYBRID', color: '#4d9fff' }, t: 3500, view: 'look', edit: 'base', zone: 'all', part: 'all', list: 'all', page: 0, own: true };
const paintOf = (look, zone, part) => {
    if (zone === 'all' && part === 'all') return L.cabinPaint(look);
    const v = look.zones[zone];
    return v ? L.slotPaint(look, v) : L.cabinPaint(look);
};
const shots = [
    ['1-wyglad', { zone: 'front', list: 'front', look: set.base, paint: paintOf(set.base, 'front', 'all') }],
    ['2-przenikanie', { edit: 'sportplus', look: set.modes.sportplus, paint: paintOf(set.modes.sportplus, 'all', 'all') }],
    ['3-staly', { look: set.base, paint: paintOf(set.base, 'all', 'all'), set: Object.assign({}, set, { modesOn: false }) }],
    ['4-profil', { view: 'profile', look: set.base, paint: 'car' }],
    ['5-zestawy', { view: 'presets', look: set.base, paint: 'car' }],
    ['7-power', { view: 'power', look: set.base, paint: 'car', power: { on: true, color: { rgb: [255, 40, 0], bright: 100 } }, powerNow: 0.45, kw: 214, maxKw: 290, electric: false, pedal: 78 }],
    ['6-listwa', { zone: 'light:1.8', list: 'front', look: set.base, paint: L.colourOf(set.base, sample()[13], Z.zoneOf, S.partOf(sample()[13])) }],
];
shots.forEach((s) => {
    const cv = new Canvas(1600, 520);
    cv.own = true; cv.target = () => cv;
    const m = Object.assign({}, base, s[1]);
    m.inherits = m.edit !== 'base' && !m.set.modes[m.edit];
    P.draw(0, cv, { accent: '#4d9fff', text: '#ffffff' }, m);
    fs.writeFileSync(path.join(out, s[0] + '.png'), cv.png());
});
['3-tryby.png'].forEach((f) => { try { fs.unlinkSync(path.join(out, f)); } catch (e) { /* gone */ } });
console.log('written to ' + out);
