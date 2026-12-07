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
const { sample, PLACES } = require(path.join(R, 'apps', 'szs_ambient', 'lin'));

function model(look, extra) {
    const set = L.defaultSet();
    set.modes.sportplus = { color: { rgb: [255, 0, 0], bright: 100 }, zones: { dash: 'car' }, anim: 'cycle', speed: 2,
        colors: [{ rgb: [255, 0, 0], bright: 100 }, { rgb: [255, 230, 0], bright: 100 }] };
    const lk = look || set.base;
    return Object.assign({ act: new Proxy({}, { get: () => () => {} }), set, mode: 'sportplus', modes: D.KIND_MODES.phev, lights: sample(),
        lightsFrom: 'sample', profile: { id: 'a', name: 'Szymon', guest: false }, perProfile: true, key: 'a', names: [{ key: 'a', name: 'Szymon', color: null }],
        t: 1234, edit: 'base', zone: 'all', look: lk, picking: lk.color, hue: 200, cabinLook: lk, cabinZone: 'all', cabinPick: true,
        notice: { text: 'test' }, part: 'all', tab: 0, own: false, cabinPart: 'all', badge: { text: 'SPORT+', color: '#4d9fff' } }, extra || {});
}

module.exports = [
    ['every tab draws on the GPU recorder and plays back', () => {
        const set = L.defaultSet();
        [0, 1, 2, 3].forEach((tab) => {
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
    ['a frame stays small; the zones and the lights of the chosen zone are buttons', () => {
        const r = new Recorder(1600, 520);
        P.draw(0, r, { accent: '#4d9fff' }, model(null, { zone: 'front', cabinZone: 'front', lightsFrom: 'car' }));
        assert.ok(r.n < 20000, 'a frame of ' + r.n + ' words');
        const keys = r.targets.map((t) => t.key).join(' ');
        ['zl:all', 'zl:roof', 'part:lower'].forEach((k) => assert.ok(keys.indexOf(k) >= 0, k + ' in ' + keys));
        assert.ok(/light:\d\.\d/.test(keys), 'a light row: ' + keys);
        // the sample's lights are not the car's; a cycle colours the whole cabin: no picking then
        const r2 = new Recorder(1600, 520);
        P.draw(0, r2, { accent: '#4d9fff' }, model(null, { zone: 'front', cabinZone: 'front' }));
        assert.ok(!/light:/.test(r2.targets.map((t) => t.key).join(' ')));
        const m3 = model(null, { edit: 'sportplus' }); m3.look = m3.set.modes.sportplus; m3.cabinLook = m3.look; m3.lightsFrom = 'car';
        const r3 = new Recorder(1600, 520);
        P.draw(0, r3, { accent: '#4d9fff' }, m3);
        assert.ok(!/zl:|part:|light:/.test(r3.targets.map((t) => t.key).join(' ')));
    }],
    ['every light the car may have gets a Polish name', () => {
        const Z = require(path.join(R, 'apps', 'szs_ambient', 'zones'));
        Object.keys(PLACES).forEach((k) => {
            const n = Z.lightName({ name: PLACES[k][0] });
            assert.ok(n && !/Driver|Passenger|door|line/.test(n), PLACES[k][0] + ' -> ' + n);
        });
        assert.ok(/4A/.test(Z.lightName({ name: 'Light 4A' })));
    }],
];
