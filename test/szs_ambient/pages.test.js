'use strict';
/* The screen on both surfaces the car uses: the GPU renderer's recorder and the software canvas. A drawing call the
 * recorder doesn't have would throw here, not in the car; a letter the font doesn't have shows as '?' in the car. */
const assert = require('assert');
const path = require('path');
const R = require('../../tools/kitpath');
const { Recorder, play } = require(path.join(R, 'kit', 'runtime', 'record'));
const { Canvas } = require(path.join(R, 'kit', 'runtime', 'canvas'));
const fonts = require(path.join(R, 'kit', 'runtime', 'fonts'));
const P = require(path.join(R, 'apps', 'szs_ambient', 'pages'));
const L = require(path.join(R, 'apps', 'szs_ambient', 'looks'));
const D = require(path.join(R, 'apps', 'szs_ambient', 'drive'));
const Z = require(path.join(R, 'apps', 'szs_ambient', 'zones'));
const { sample, PLACES } = require(path.join(R, 'apps', 'szs_ambient', 'lin'));

const RED = { rgb: [255, 0, 0], bright: 100 }, YEL = { rgb: [255, 255, 0], bright: 100 };
function model(extra) {
    const set = L.defaultSet();
    set.modes.sportplus = { color: RED, zones: { dash: 'car' }, lights: {}, anim: 'cycle', speed: 2, colors: [RED, YEL] };
    set.base.zones.front = { rgb: [255, 0, 0], bright: 100, anim: 'cycle', colors: [RED, YEL], speed: 3 };
    set.presets = [{ name: 'Zestaw 1', look: set.modes.sportplus }];
    const m = Object.assign({ act: new Proxy({}, { get: () => () => {} }), set, mode: 'sportplus', modes: D.KIND_MODES.phev, lights: sample(),
        lightsFrom: 'car', profile: { id: 'a', name: 'Szymon', guest: false }, perProfile: true, key: 'a', names: [{ key: 'a', name: 'Szymon', color: null }],
        t: 1234, view: 'look', edit: 'base', zone: 'all', part: 'all', list: 'all', page: 0, own: true, look: set.base,
        notice: { text: 'test' }, badge: { text: 'SPORT+', color: '#4d9fff' } }, extra || {});
    if (!m.paint) m.paint = L.cabinPaint(m.look);
    return m;
}
const keysOf = (r) => r.targets.map((t) => t.key).join(' ');

module.exports = [
    ['every page draws on the GPU recorder and plays back on the canvas', () => {
        const ms = [model(), model({ view: 'presets' }), model({ view: 'profile' }),
            model({ zone: 'front', list: 'front' }), model({ zone: 'light:1.8', list: 'front' }),
            model({ edit: 'sportplus' }), model({ set: Object.assign(L.defaultSet(), { modesOn: false }) }), model({ paint: 'car' })];
        ms[3].paint = L.slotPaint(ms[3].look, ms[3].look.zones.front);
        ms[5].look = ms[5].set.modes.sportplus; ms[5].paint = L.cabinPaint(ms[5].look);
        ms.forEach((m, i) => {
            const r = new Recorder(1600, 520);
            P.draw(0, r, { accent: '#4d9fff', text: '#ffffff' }, m);
            assert.ok(r.n > 100, 'page ' + i + ' recorded ' + r.n + ' words');
            assert.ok(r.n < 30000, 'page ' + i + ': a frame of ' + r.n + ' words');
            assert.ok(r.targets.length > 3, 'page ' + i + ' has buttons');
            play(r.words(), new Canvas(1600, 520));
            P.draw(0, new Canvas(1600, 520), { accent: '#4d9fff' }, m);
        });
    }],
    ['the buttons, in the order the page reads (the knob goes that way)', () => {
        const r = new Recorder(1600, 520);
        P.draw(0, r, { accent: '#4d9fff' }, model({ zone: 'front', list: 'front', paint: { rgb: [255, 0, 0], bright: 100, anim: 'cycle', colors: [RED, YEL], speed: 3 } }));
        const keys = keysOf(r), at = (k) => keys.indexOf(k);
        ['view:look', 'modesOn:0', 'edit:base', 'edit:sportplus', 'zone:all', 'zone:roof', 'part:lower', 'light:', 'zoneReset', 'anim:cycle', 'speed:3', 'car', 'bright:10', 'sw:0', 'sw:31', 'drop:0', 'drop:1', 'clear']
            .reduce((prev, k) => { assert.ok(at(k) > prev, k + ' after the one before it: ' + keys); return at(k); }, -1);
        // the sample's lights are not the car's: shown, not picked
        const r2 = new Recorder(1600, 520);
        P.draw(0, r2, { accent: '#4d9fff' }, model({ lightsFrom: 'sample' }));
        assert.ok(!/light:/.test(keysOf(r2)));
        // a look by driving mode off: no mode to pick
        const r3 = new Recorder(1600, 520);
        P.draw(0, r3, { accent: '#4d9fff' }, model({ set: Object.assign(L.defaultSet(), { modesOn: false }) }));
        assert.ok(!/edit:/.test(keysOf(r3)));
    }],
    ['every letter on every page is in the font (none shows as ?)', () => {
        const seen = new Set();
        const cv = new Canvas(1600, 520);
        const real = cv.text.bind(cv);
        cv.text = (s, x, y, size, c, o) => { seen.add(String(s) + '|' + ((o && o.font) || 'label') + '|' + size); return real(s, x, y, size, c, o); };
        cv.own = true;
        [model(), model({ view: 'presets' }), model({ view: 'profile' }), model({ view: 'power', powerNow: 0.4, kw: 120, maxKw: 290 }), model({ edit: 'sportplus' })].forEach((m) => P.draw(0, cv, { accent: '#4d9fff', text: '#ffffff' }, m));
        seen.forEach((k) => {
            const parts = k.split('|'), s = parts[0], f = fonts.get(parts[1], Number(parts[2]) || 16, s);
            Array.from(s).forEach((ch) => assert.ok(f.glyphs[ch.codePointAt(0)], 'no "' + ch + '" in ' + parts[1] + ' for "' + s + '"'));
        });
        assert.ok(seen.size > 5);
    }],
    ['every light the car may have gets a Polish name', () => {
        Object.keys(PLACES).forEach((k) => {
            const n = Z.lightName({ name: PLACES[k][0] });
            assert.ok(n && !/Driver|Passenger|door|line/.test(n), PLACES[k][0] + ' -> ' + n);
        });
        assert.ok(/4A/.test(Z.lightName({ name: 'Light 4A' })));
    }],
    ['a light shows its zone\'s own effect: the doors cycle, the dash stays still', () => {
        const m = model(), door = sample().filter((l) => /front door line/i.test(l.name))[0], dash = sample().filter((l) => /^Dash/.test(l.name))[0];
        assert.notDeepStrictEqual(P.colorAt(m.look, door, 0).rgb, P.colorAt(m.look, door, 4000).rgb);
        assert.deepStrictEqual(P.colorAt(m.look, dash, 0), P.colorAt(m.look, dash, 4000));
        assert.strictEqual(P.SWATCHES.length, 32);
    }],
    ['a saved look: a USE button, and IN USE once it is the look edited', () => {
        const keys = (m) => { const r = new Recorder(1600, 520); P.draw(0, r, { accent: '#4d9fff' }, m); return keysOf(r); };
        const seen = [];
        const words = (m) => { const r = new Recorder(1600, 520); const t = r.text.bind(r); r.text = (s, ...x) => { seen.push(String(s)); return t(s, ...x); }; P.draw(0, r, { accent: '#4d9fff' }, m); };
        const set = L.defaultSet();
        set.presets = [{ name: 'Zestaw 1', look: set.modes.sportplus }];
        assert.ok(/presetUse:0/.test(keys(model({ view: 'presets', set, look: set.base }))));
        words(model({ view: 'presets', set, look: set.base }));
        assert.ok(seen.some((w) => /^USE$/.test(w.trim())) && !seen.some((w) => /IN\s+USE/.test(w)));
        seen.length = 0;
        words(model({ view: 'presets', set, look: JSON.parse(JSON.stringify(set.modes.sportplus)) }));
        assert.ok(seen.some((w) => /IN\s+USE/.test(w)));
    }],
    ['drivers by name: the guest as GUEST, never the profile id', () => {
        const seen = [];
        const r = new Recorder(1600, 520); const t = r.text.bind(r); r.text = (s, ...x) => { seen.push(String(s)); return t(s, ...x); };
        const id = 'de.bmw.infotainment.personalization.UserAccountManager.guest';
        P.draw(0, r, { accent: '#4d9fff' }, model({ view: 'profile', perProfile: true, key: id, profile: { id, guest: true },
            names: [{ key: id, name: null }, { key: 'de.bmw.infotainment.personalization.UserAccountManager.i03', name: null }, { key: 'x.i02', name: 'Szymon' }] }));
        assert.ok(!seen.some((w) => /UserAccountManager|guest/.test(w)), seen.join('|'));
        assert.ok(seen.some((w) => /GUEST/.test(w)) && seen.some((w) => /DRIVER\s+3/.test(w)) && seen.indexOf('Szymon') >= 0);
    }],
    ['one look: the strip shows every zone in its colour, not only the dash', () => {
        const fills = [];
        const r = new Recorder(1600, 520); const f = r.fillRect.bind(r); r.fillRect = (x, y, w, h, c) => { fills.push({ y, c: String(c).toLowerCase() }); return f(x, y, w, h, c); };
        const set = Object.assign(L.defaultSet(), { modesOn: false });
        set.base.zones = { dash: { rgb: [255, 0, 0], bright: 100, anim: 'solid' } };    // the dash red, the rest the cabin's blue
        P.draw(0, r, { accent: '#4d9fff' }, model({ set, look: set.base }));
        const row = fills.filter((x) => x.y > 56 && x.y < 140).map((x) => x.c);
        assert.ok(row.indexOf('#ff0000') >= 0, 'the dash red in the strip: ' + row.join(' '));
        assert.ok(row.some((c) => c !== '#ff0000' && c !== '#4a5260'), 'the other zones in their colour');
    }],
    ['the driver page and the brightness show what the lights show, not an old cabin colour', () => {
        const set = Object.assign(L.defaultSet(), { modesOn: false });
        sample().forEach((l) => { set.base.lights[L.lightId(l)] = { rgb: [255, 0, 0], bright: 100, anim: 'solid' }; });   // every light red, the cabin colour still blue
        const cols = (m) => {
            const out = [], r = new Recorder(1600, 520);
            ['circle', 'roundRect', 'fillRect'].forEach((f) => { const g = r[f].bind(r); r[f] = (...a) => { out.push(String(a[a.length - 1]).toLowerCase()); return g(...a); }; });
            P.draw(0, r, { accent: '#4d9fff' }, m);
            return out;
        };
        assert.ok(cols(model({ view: 'profile', set, look: set.base, lights: sample(), lightsFrom: 'car' })).indexOf('#ff0000') >= 0, 'the driver page red');
        const bars = [], r = new Recorder(1600, 520), g = r.roundRect.bind(r);
        r.roundRect = (x, y, w, h, rad, c) => { if (w === 34) bars.push(String(c).toLowerCase()); return g(x, y, w, h, rad, c); };
        P.draw(0, r, { accent: '#4d9fff' }, model({ set, look: set.base, lights: sample(), lightsFrom: 'car', paint: L.cabinPaint(set.base) }));
        assert.ok(bars.indexOf('#ff0000') >= 0, 'the brightness bars red: ' + bars.join(' '));
    }],
];
