'use strict';
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const L = require('../../apps/szs_ambient/looks');
const S = require('../../apps/szs_ambient/scenes');
const Z = require('../../apps/szs_ambient/zones');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'szs-ambient-'));
const quiet = { info() {}, warn() {} };
const RED = { rgb: [255, 0, 0], bright: 100 }, BLUE = { rgb: [0, 70, 255], bright: 80 }, YEL = { rgb: [255, 230, 0], bright: 100 };
const light = (name) => ({ name, part: 'upper', x: 0.5, y: 0.5 });

module.exports = [
    ['a mode with its own look shows it, others the everyday look', () => {
        const s = L.defaultSet();
        s.modes.hybrid = null;
        assert.deepStrictEqual(L.lookFor(s, 'sportplus').color.rgb, [255, 0, 0]);
        assert.strictEqual(L.lookFor(s, 'hybrid'), s.base);
        assert.strictEqual(L.lookFor(s, null), s.base);
        s.modesOn = false;
        assert.strictEqual(L.lookFor(s, 'sportplus'), s.base);
    }],
    ['shared colours when the profile option is off, a guest or no profile', () => {
        const looks = L.createLooks({ file: null, log: quiet });
        assert.strictEqual(looks.keyFor(false, 'u1', false), 'shared');
        assert.strictEqual(looks.keyFor(true, 'u1', true), 'shared');
        assert.strictEqual(looks.keyFor(true, null, false), 'shared');
        assert.strictEqual(looks.keyFor(true, 'u1', false), 'u1');
        assert.strictEqual(looks.keyFor(true, '../etc', false), 'shared');
    }],
    ['each profile keeps its own colours, a new one starts from the shared ones', () => {
        const file = path.join(tmp(), 'looks.json');
        const looks = L.createLooks({ file, log: quiet });
        looks.update('shared', (s) => { s.base.color = BLUE; });
        looks.update('u1', (s) => { s.base.color = RED; });
        assert.deepStrictEqual(looks.set('u2').base.color, BLUE);
        assert.deepStrictEqual(looks.set('u1').base.color, RED);
        assert.deepStrictEqual(looks.set('shared').base.color, BLUE);
        // kept across a restart
        const again = L.createLooks({ file, log: quiet });
        assert.deepStrictEqual(again.set('u1').base.color, RED);
        assert.deepStrictEqual(again.set('u2').base.color, BLUE);
        again.name('u1', 'Szymon');
        assert.deepStrictEqual(again.names().filter((n) => n.key === 'u1')[0].name, 'Szymon');
        again.resetProfile('u1');
        assert.deepStrictEqual(again.set('u1').base.color, BLUE);
    }],
    ['a broken file is put aside and the app starts fresh', () => {
        const file = path.join(tmp(), 'looks.json');
        fs.writeFileSync(file, '{ not json');
        const looks = L.createLooks({ file, log: quiet });
        assert.ok(fs.existsSync(file + '.bad'));
        assert.deepStrictEqual(looks.set('shared').base.color, L.defaultSet().base.color);
    }],
    ['looks are cleaned: colours clamped, bad zones and animations dropped, at most 8 cycle colours', () => {
        const l = L.cleanLook({ color: { rgb: [300, -5, 10.4], bright: 150 }, zones: { dash: 'car', front: { rgb: [1, 2] }, nope: RED },
            anim: 'rainbow', colors: [RED, RED, RED, RED, RED, RED, RED, RED, RED, RED, 'x'], speed: 9 });
        assert.deepStrictEqual(l.color, { rgb: [255, 0, 10], bright: 100 });
        assert.deepStrictEqual(l.zones, { dash: 'car' });
        assert.strictEqual(l.anim, 'solid');
        assert.strictEqual(l.colors.length, 8);
        assert.strictEqual(l.speed, 2);
    }],
    ['zones: each light name lands in its zone', () => {
        assert.strictEqual(Z.zoneOf(light('Dash line centre')), 'dash');
        assert.strictEqual(Z.zoneOf(light('Driver front door line')), 'front');
        assert.strictEqual(Z.zoneOf(light('Passenger rear door pocket')), 'rear');
        assert.strictEqual(Z.zoneOf(light('Footwell driver rear')), 'footwell');
        assert.strictEqual(Z.zoneOf(light('Console line driver front')), 'console');
        assert.strictEqual(Z.zoneOf(light('Cupholder front')), 'console');
        assert.strictEqual(Z.zoneOf(light('Sunroof rear left')), 'roof');
        assert.strictEqual(Z.zoneOf(light('Light 7F')), 'roof');
    }],
    ['a zone gets its own colour, a zone given to the car is left to it', () => {
        const look = { color: BLUE, zones: { footwell: RED, dash: 'car' }, anim: 'solid' };
        const r = L.sceneOf(look, Z.zoneOf);
        assert.deepStrictEqual(r.carZones, ['dash']);
        assert.deepStrictEqual(S.lightAt(r.scene, light('Footwell driver front'), 0), RED);
        assert.deepStrictEqual(S.lightAt(r.scene, light('Driver front door line'), 0), BLUE);
    }],
    ['the car\'s own colour everywhere is no scene', () => {
        const r = L.sceneOf({ color: null, zones: {}, anim: 'solid' }, Z.zoneOf);
        assert.strictEqual(r.scene, null);
        assert.strictEqual(r.carZones.length, Z.ZONES.length);
        // ... but a zone with a colour still is one, the rest the car's
        const z = L.sceneOf({ color: null, zones: { footwell: RED }, anim: 'solid' }, Z.zoneOf);
        assert.ok(z.scene);
        assert.strictEqual(z.carZones.indexOf('footwell'), -1);
    }],
    ['Przenikanie flows through the driver\'s colours in turn and back to the first', () => {
        const look = { color: RED, zones: {}, anim: 'cycle', colors: [RED, { rgb: [255, 80, 0], bright: 100 }, YEL], speed: 2 };
        const sc = L.sceneOf(look, Z.zoneOf).scene, l = light('Dash line centre');
        assert.strictEqual(sc.kind, 'cycle');
        assert.ok(S.moves(sc));
        assert.deepStrictEqual(S.lightAt(sc, l, 0).rgb, [255, 0, 0]);
        assert.deepStrictEqual(S.lightAt(sc, l, 5000).rgb, [255, 80, 0]);
        assert.deepStrictEqual(S.lightAt(sc, l, 10000).rgb, [255, 230, 0]);
        assert.deepStrictEqual(S.lightAt(sc, l, 15000).rgb, [255, 0, 0]);
        // half way between red and orange: in between, no jump
        const mid = S.lightAt(sc, l, 2500).rgb;
        assert.ok(mid[1] > 20 && mid[1] < 60, String(mid));
        // slow is slower
        const slow = L.sceneOf(Object.assign({}, look, { speed: 1 }), Z.zoneOf).scene;
        assert.ok(S.lightAt(slow, l, 5000).rgb[1] < 80);
    }],
    ['Przenikanie with fewer than two colours is the look\'s still colour', () => {
        const sc = L.sceneOf({ color: BLUE, zones: {}, anim: 'cycle', colors: [RED] }, Z.zoneOf).scene;
        assert.strictEqual(sc.kind, 'solid');
        assert.deepStrictEqual(S.lightAt(sc, light('Dash line centre'), 0), BLUE);
    }],
    ['a change blends from the old colour to the new one, then stays on the new', () => {
        const next = L.sceneOf({ color: RED, zones: {}, anim: 'solid' }, Z.zoneOf).scene, l = light('Dash line centre');
        const b = L.blendTo(next, () => BLUE);
        assert.strictEqual(b.kind, 'blend');
        assert.strictEqual(S.lasts(b), 1500);
        assert.strictEqual(b.then, next);
        assert.deepStrictEqual(S.lightAt(b, l, 0), BLUE);
        assert.deepStrictEqual(S.lightAt(b, l, 1500), RED);
        const mid = S.lightAt(b, l, 750);
        assert.ok(mid.rgb[0] > 100 && mid.rgb[2] > 20, JSON.stringify(mid));
        assert.strictEqual(L.blendTo(null, () => BLUE), null);
        assert.strictEqual(L.blendTo(next, null), next);
    }],
    ['a light: its own colour, its zone part\'s, its zone\'s, the cabin part\'s, the look\'s', () => {
        const GRN = { rgb: [0, 255, 0], bright: 50 }, WHT = { rgb: [255, 255, 255], bright: 100 };
        const lk = L.cleanLook({ color: BLUE, zones: { dash: RED, 'dash:lower': YEL, 'all:lower': GRN, front: 'car' }, lights: { '0.3': WHT } });
        const at = (l) => { const v = L.colourOf(lk, l, Z.zoneOf); return v === 'car' ? v : { rgb: v.rgb, bright: v.bright }; };
        assert.deepStrictEqual(at({ name: 'Dash line centre', part: 'upper', bus: 0, nad: 1 }), RED);
        assert.deepStrictEqual(at({ name: 'Dash decor centre', part: 'lower', bus: 0, nad: 2 }), YEL);
        assert.deepStrictEqual(at({ name: 'Footwell driver front', part: 'lower', bus: 1, nad: 4 }), GRN);
        assert.deepStrictEqual(at({ name: 'Console line driver front', part: 'upper', bus: 1, nad: 5 }), BLUE);
        assert.strictEqual(at({ name: 'Driver front door line', part: 'upper', bus: 1, nad: 8 }), 'car');
        assert.deepStrictEqual(at({ name: 'Passenger front door line', part: 'upper', bus: 0, nad: 3 }), WHT);   // its own, over front: car
        // the scene: the car's lights given back one by one, the rest picked
        const sc = L.sceneOf(lk, Z.zoneOf);
        assert.ok(sc.car({ name: 'Driver front door line', part: 'upper', bus: 1, nad: 8 }));
        assert.ok(!sc.car({ name: 'Passenger front door line', part: 'upper', bus: 0, nad: 3 }));
        assert.deepStrictEqual(sc.scene.pick({ name: 'Dash decor centre', part: 'lower', bus: 0, nad: 2 }), YEL);
        assert.deepStrictEqual(sc.carZones, ['front']);
    }],
    ['parts, single lights and presets survive looks.json and a restart; junk is dropped', () => {
        const file = path.join(tmp(), 'looks.json');
        const a = L.createLooks({ file, log: quiet });
        a.update('shared', (s) => {
            s.base.zones['footwell:lower'] = RED;
            s.base.zones['all:upper'] = 'car';
            s.base.zones['bogus:upper'] = RED;
            s.base.lights = { '1.8': YEL, '../x': RED, '0.3': 'car' };
            s.presets.push({ name: 'Wieczór', look: JSON.parse(JSON.stringify(s.base)) });
            for (let i = 0; i < 12; i++) s.presets.push({ name: '', look: {} });
        });
        const b = L.createLooks({ file, log: quiet }).set('shared');
        assert.deepStrictEqual(b.base.zones['footwell:lower'], RED);
        assert.strictEqual(b.base.zones['all:upper'], 'car');
        assert.strictEqual(b.base.zones['bogus:upper'], undefined);
        assert.deepStrictEqual(b.base.lights, { '1.8': YEL, '0.3': 'car' });
        assert.strictEqual(b.presets.length, L.MAX_PRESETS);
        assert.strictEqual(b.presets[0].name, 'Wieczór');
        assert.deepStrictEqual(b.presets[0].look.lights['1.8'], YEL);
        assert.strictEqual(b.presets[1].name, 'Zestaw 2');
    }],
    ['each zone its own effect: the doors cycle, the dash stays still, on one clock', () => {
        const lk = L.cleanLook({ color: BLUE, zones: { front: { rgb: [255, 0, 0], bright: 100, anim: 'cycle', colors: [RED, YEL], speed: 3 } } });
        const sc = L.sceneOf(lk, Z.zoneOf).scene;
        assert.strictEqual(sc.kind, 'mix');
        assert.ok(S.moves(sc));
        const dash = { name: 'Dash line centre', part: 'upper', bus: 0, nad: 1 }, door = { name: 'Driver front door line', part: 'upper', bus: 1, nad: 8 };
        const d0 = S.lightAt(sc, dash, 0), d1 = S.lightAt(sc, dash, 2000);
        assert.deepStrictEqual(d0, d1);
        assert.deepStrictEqual(d0.rgb, BLUE.rgb);
        const a = S.lightAt(sc, door, 0), b = S.lightAt(sc, door, 1400);
        assert.deepStrictEqual(a.rgb, RED.rgb);
        assert.notDeepStrictEqual(a.rgb, b.rgb);
        // a blend into it starts each light from its first colour
        assert.deepStrictEqual(sc.pick(door).rgb, RED.rgb);
        // the whole cabin cycling with the front doors still: the doors keep their colour
        const lk2 = L.cleanLook({ color: RED, anim: 'cycle', colors: [RED, YEL], zones: { front: { rgb: [0, 0, 255], bright: 90 } } });
        const sc2 = L.sceneOf(lk2, Z.zoneOf).scene;
        assert.strictEqual(sc2.kind, 'mix');
        assert.deepStrictEqual(S.lightAt(sc2, door, 2500).rgb, [0, 0, 255]);
        assert.notDeepStrictEqual(S.lightAt(sc2, dash, 2500).rgb, RED.rgb);
        // a zone's colour without its own effect breathes with the look
        const lk3 = L.cleanLook({ color: BLUE, anim: 'breathing', zones: { front: { rgb: [0, 0, 255], bright: 90 } } });
        assert.strictEqual(L.colourOf(lk3, door, Z.zoneOf).anim, 'breathing');
        // all still: one solid scene; one paint for all: its own scene
        assert.strictEqual(L.sceneOf(L.cleanLook({ color: BLUE, zones: { front: RED } }), Z.zoneOf).scene.kind, 'solid');
        assert.strictEqual(L.sceneOf(L.cleanLook({ color: BLUE, anim: 'cycle', colors: [RED, YEL] }), Z.zoneOf).scene.kind, 'cycle');
    }],
    ['looks.json written by 0.1.0 loads as it was', () => {
        const file = path.join(tmp(), 'looks.json');
        const look = { color: { rgb: [0, 70, 255], bright: 80 }, zones: { footwell: { rgb: [255, 255, 255], bright: 60 }, 'dash:lower': 'car' },
            lights: { '1.8': { rgb: [255, 0, 0], bright: 100 } }, anim: 'cycle', colors: [RED, YEL, BLUE], speed: 3 };
        const set = { base: look, modesOn: false, modes: { sportplus: { color: RED, zones: {}, lights: {}, anim: 'breathing', colors: [], speed: 1 }, hybrid: null },
            presets: [{ name: 'Zestaw 1', look }] };
        fs.writeFileSync(file, JSON.stringify({ v: 1, shared: set, profiles: { 'acc-1': { name: 'Szymon', set } } }));
        const L2 = L.createLooks({ file, log: quiet });
        [L2.set('shared'), L2.set('acc-1')].forEach((got) => {
            assert.deepStrictEqual(got.base, look);
            assert.strictEqual(got.modesOn, false);
            assert.deepStrictEqual(got.modes.sportplus.color, RED);
            assert.strictEqual(got.modes.sportplus.anim, 'breathing');
            assert.strictEqual(got.modes.hybrid, null);
            assert.deepStrictEqual(got.presets[0].look, look);
        });
        assert.strictEqual(L2.names()[0].name, 'Szymon');
        assert.ok(!fs.existsSync(file + '.bad'));
    }],
    ['POWER is each look\'s: off with red at first, kept as set, an old look without it off', () => {
        assert.deepStrictEqual(L.powerOf(L.defaultSet().base), { on: false, color: { rgb: [255, 0, 0], bright: 100 } });
        const s = L.cleanSet({ base: {}, modes: { sport: { power: { on: true, color: { rgb: [0, 255, 0], bright: 60 } } } } });
        assert.deepStrictEqual(s.modes.sport.power, { on: true, color: { rgb: [0, 255, 0], bright: 60 } });
        assert.strictEqual(L.powerOf(s.base).on, false);
        assert.strictEqual(L.cleanLook({}).power, undefined);
    }],
];
