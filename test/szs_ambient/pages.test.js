'use strict';
/* The screen on both surfaces the car uses: the GPU renderer's recorder (with the car as a cached layer) and the
 * software canvas. A drawing call the recorder doesn't have would throw here, not in the car. */
const assert = require('assert');
const path = require('path');
const R = require('../../tools/kitpath');
const { Recorder, play } = require(path.join(R, 'kit', 'runtime', 'record'));
const { Canvas } = require(path.join(R, 'kit', 'runtime', 'canvas'));
const P = require(path.join(R, 'apps', 'szs_ambient', 'pages'));
const L = require(path.join(R, 'apps', 'szs_ambient', 'looks'));
const D = require(path.join(R, 'apps', 'szs_ambient', 'drive'));
const { carGeom } = require(path.join(R, 'apps', 'szs_ambient', 'cartop'));
const { sample, PLACES } = require(path.join(R, 'apps', 'szs_ambient', 'lin'));

function model(look, extra) {
    const set = L.defaultSet();
    set.modes.sportplus = { color: { rgb: [255, 0, 0], bright: 100 }, zones: { dash: 'car' }, anim: 'cycle', speed: 2,
        colors: [{ rgb: [255, 0, 0], bright: 100 }, { rgb: [255, 230, 0], bright: 100 }] };
    const lk = look || set.base;
    return Object.assign({ act: new Proxy({}, { get: () => () => {} }), set, mode: 'sportplus', modes: D.KIND_MODES.phev, lights: sample(),
        lightsFrom: 'sample', profile: { id: 'a', name: 'Szymon', guest: false }, perProfile: true, key: 'a', names: [{ key: 'a', name: 'Szymon', color: null }],
        t: 1234, edit: 'base', zone: 'all', look: lk, picking: lk.color, hue: 200, cabinLook: lk, cabinZone: 'all', cabinPick: true,
        notice: { text: 'test' }, badge: { text: 'SPORT+', color: '#4d9fff' } }, extra || {});
}

module.exports = [
    ['every tab draws on the GPU recorder and plays back', () => {
        const set = L.defaultSet();
        [0, 1, 2].forEach((tab) => {
            const r = new Recorder(1600, 520);
            P.draw(tab, r, { accent: '#4d9fff', text: '#ffffff' }, model(null));
            assert.ok(r.n > 100, 'tab ' + tab + ' recorded ' + r.n + ' words');
            assert.ok(r.targets.length > 3, 'tab ' + tab + ' has buttons');
            const cv = new Canvas(1600, 520);
            play(r.words(), cv);
        });
        // Przenikanie, a zone chosen, a mode being edited
        const m = model(null, { edit: 'sportplus', zone: 'footwell', cabinZone: 'footwell' });
        m.look = m.set.modes.sportplus; m.cabinLook = m.look;
        P.draw(0, new Recorder(1600, 520), { accent: '#4d9fff' }, m);
        P.draw(0, new Canvas(1600, 520), { accent: '#4d9fff' }, m);
        assert.ok(set);
    }],
    ['the car is one cached layer, not redrawn every frame', () => {
        const r = new Recorder(1600, 520);
        P.draw(1, r, { accent: '#4d9fff' }, model(null));
        assert.strictEqual(r.layersUsed && r.layersUsed.size, 1);
        assert.ok(r.n < 20000, 'a frame of ' + r.n + ' words');
    }],
    ['every light place lands inside the cabin, the doors\' lights on the doors', () => {
        const box = { x: 64, y: 72, w: 252, h: 444 }, g = carGeom(box);
        Object.keys(PLACES).forEach((k) => {
            const p = PLACES[k], pts = [[p[2], p[3]]].concat(p[4] != null ? [[p[4], p[5]]] : []);
            pts.forEach((f) => {
                const q = g.at(f[0], f[1]);
                assert.ok(q[0] >= box.x && q[0] <= box.x + box.w, p[0] + ' x ' + q[0]);
                assert.ok(q[1] >= box.y && q[1] <= box.y + box.h, p[0] + ' y ' + q[1]);
                if (/door (line|decor)/i.test(p[0])) assert.ok(q[0] <= box.x + g.door + 2 || q[0] >= box.x + box.w - g.door - 2, p[0] + ' on its door');
            });
        });
    }],
];
