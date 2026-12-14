'use strict';
/* The light driver (lights.js) through the gate on a made-up body module: what reaches the LIN modules. */
const assert = require('assert');
const { Lights } = require('../../apps/szs_ambient/lights');
const { gate } = require('../../apps/szs_ambient/gate');
const { BUSES } = require('../../apps/szs_ambient/lin');
const L = require('../../apps/szs_ambient/looks');
const Z = require('../../apps/szs_ambient/zones');
const D = require('../../apps/szs_ambient/drive');

const quiet = { info() {}, warn() {}, error() {} };
const wait = (ms) => new Promise((res) => setTimeout(res, ms));

/** A body module with bus 1: dash centre (0x15), footwell driver front (0x01); bus 2: front door line (0x05), footwell passenger (0x03). */
function bdc(layout) {
    const writes = [], buses = layout || [[0x15, 0x01], [0x05, 0x03]];
    const read = (bus) => {
        const out = [0x62].concat(BUSES[bus].read);
        for (let i = 0; i < 26; i++) {
            const loc = buses[bus][i];
            out.push.apply(out, loc ? [loc, 0, 0, 0, 100, 0, 0, 0, 0, 0] : [0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        }
        return out;
    };
    return {
        writes,
        physical(t, sid, data) {
            if (sid === 0x22 && data[0] === 0xf1) return Promise.resolve([0x62, 0xf1, data[1], 0x0f, 0x26, 0x80]);
            if (sid === 0x22) return Promise.resolve(read(data[0] === BUSES[0].read[0] ? 0 : 1));
            if (this.fail > 0) { this.fail--; return Promise.resolve(null); }
            writes.push({ t, bus: data[0] === BUSES[0].write[0] ? 0 : 1, nad: data[2], on: data[3], bright: data[4], rgb: [data[5], data[6], data[7]], secs: data[8] });
            return Promise.resolve([0x6e, data[0], data[1]]);
        },
        functional() { return Promise.resolve(new Map()); },
    };
}

async function start(layout) {
    const b = bdc(layout), lights = new Lights({ diag: gate(b), log: quiet, checkMs: 30 });
    await lights.find();
    return { b, lights };
}
const lastOn = (b, bus, nad) => b.writes.filter((w) => w.bus === bus && (w.nad === nad || w.nad === 0)).pop();

module.exports = [
    ['the modules are found and named into zones', async () => {
        const { lights } = await start();
        assert.strictEqual(lights.lights.length, 4);
        assert.deepStrictEqual(lights.lights.map((l) => Z.zoneOf(l)).sort(), ['dash', 'footwell', 'footwell', 'front']);
        lights.stop();
    }],
    ['a PHEV mode change puts that mode\'s colour on every light', async () => {
        const { b, lights } = await start();
        const set = L.defaultSet();
        set.modes.electric = { color: { rgb: [0, 170, 255], bright: 90 }, zones: {}, anim: 'solid', colors: [], speed: 2 };
        // the car sends 20 (PHEV_ELECTRIC_STANDARD): not Eco Pro, Electric
        const mode = D.modeOf({ actualValueModeDrivingExperience: 20 }).mode;
        lights.show(L.sceneOf(L.lookFor(set, mode), Z.zoneOf).scene);
        await wait(150);
        [[0, 1], [0, 2], [1, 1], [1, 2]].forEach((x) => assert.deepStrictEqual(lastOn(b, x[0], x[1]).rgb, [0, 170, 254], JSON.stringify(x)));
        assert.strictEqual(lastOn(b, 0, 1).bright, 90);
        lights.stop();
    }],
    ['a zone with its own colour and a zone left to the car', async () => {
        const { b, lights } = await start();
        const look = { color: { rgb: [0, 70, 255], bright: 80 }, zones: { footwell: { rgb: [254, 254, 254], bright: 50 }, dash: 'car' }, anim: 'solid' };
        const r = L.sceneOf(look, Z.zoneOf);
        lights.carOwn('zones', (l) => r.carZones.indexOf(Z.zoneOf(l)) >= 0);
        lights.show(r.scene);
        await wait(150);
        const byLoc = (loc) => { const l = lights.lights.filter((x) => x.loc === loc)[0]; return lastOn(b, l.bus, l.nad); };
        assert.deepStrictEqual(byLoc(0x01).rgb, [254, 254, 254]);     // footwell
        assert.deepStrictEqual(byLoc(0x03).rgb, [254, 254, 254]);     // footwell
        assert.deepStrictEqual(byLoc(0x05).rgb, [0, 70, 254]);        // door: the look's colour
        // the dash is the car's: never given a colour by NAD (a bus-wide write only when every light of the bus is ours)
        assert.ok(!b.writes.some((w) => w.bus === 0 && w.nad === 1 && w.on === 1));
        lights.stop();
    }],
    ['the car\'s own colour gives every bus back', async () => {
        const { b, lights } = await start();
        lights.show(L.sceneOf({ color: { rgb: [255, 0, 0], bright: 100 }, zones: {}, anim: 'solid' }, Z.zoneOf).scene);
        await wait(100);
        lights.carColour();
        await wait(100);
        assert.ok(b.writes.some((w) => w.bus === 0 && w.nad === 0 && w.on === 0));
        assert.ok(b.writes.some((w) => w.bus === 1 && w.nad === 0 && w.on === 0));
        lights.stop();
    }],
    ['breathing over a light of its own colour: no NAD 0 on its bus (it would flash the breathing colour)', async () => {
        const { b, lights } = await start([[0x15, 0x01, 0x03], [0x05]]);
        const look = L.cleanLook({ color: { rgb: [0, 70, 255], bright: 80 }, anim: 'breathing', speed: 3, lights: { '0.1': { rgb: [255, 0, 0], bright: 100, anim: 'solid' } } });
        lights.show(L.sceneOf(look, Z.zoneOf, require('../../apps/szs_ambient/scenes').partOf).scene);
        await wait(1500);
        const bus0 = b.writes.filter((w) => w.bus === 0 && w.on === 1);
        assert.ok(bus0.length > 2, 'bus 0 written');
        assert.ok(bus0.every((w) => w.nad !== 0), 'no NAD 0: ' + JSON.stringify(bus0.map((w) => w.nad)));
        assert.ok(bus0.filter((w) => w.nad === 1).every((w) => w.rgb[0] > 250 && w.rgb[2] === 0), 'the red light stays red');
        lights.stop();
    }],
    ['one light cycling: only it is written frame by frame, the still ones are left alone', async () => {
        const { b, lights } = await start([[0x15, 0x01, 0x03], [0x05]]);
        const RED = { rgb: [255, 0, 0], bright: 100 }, BLUE = { rgb: [0, 0, 255], bright: 100 };
        const look = L.cleanLook({ color: { rgb: [0, 70, 255], bright: 80 }, anim: 'solid', lights: { '0.1': { rgb: [255, 0, 0], bright: 100, anim: 'cycle', colors: [RED, BLUE], speed: 3 } } });
        lights.show(L.sceneOf(look, Z.zoneOf, require('../../apps/szs_ambient/scenes').partOf).scene);
        await wait(7000);                                    // (a moving light's hold is 5 s, renewed every 3 s)
        const bus0 = b.writes.filter((w) => w.bus === 0 && w.on === 1);
        assert.ok(bus0.every((w) => w.nad !== 0), 'no NAD 0 over the cycling light');
        assert.ok(bus0.filter((w) => w.nad === 1).length >= 5, 'the cycling light written often: ' + bus0.length);
        [2, 3].forEach((n) => assert.ok(bus0.filter((w) => w.nad === n).length <= 2, 'still light ' + n + ' written once (and once more)'));
        lights.stop();
    }],
    ['the buses take turns: the dash (bus 2) is not left waiting behind every light of bus 1', async () => {
        const { b, lights } = await start([[0x05, 0x06, 0x07, 0x08, 0x09, 0x0a], [0x15]]);
        const cols = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [0, 255, 255], [255, 0, 255]];
        const own = {}; cols.forEach((c, i) => { own['0.' + (i + 1)] = { rgb: c, bright: 100, anim: 'solid' }; });
        const look = L.cleanLook({ color: { rgb: [0, 70, 255], bright: 80 }, anim: 'solid', lights: own });
        lights.show(L.sceneOf(look, Z.zoneOf, require('../../apps/szs_ambient/scenes').partOf).scene);
        await wait(150);
        const on = b.writes.filter((w) => w.on === 1);
        const dash = on.findIndex((w) => w.bus === 1);
        assert.ok(dash >= 0 && dash <= 1, 'the dash among the first two writes, not after bus 1\'s six: ' + dash);
        lights.stop();
    }],
    ['a moving look\'s hold lasts two frames when a frame is long (the dash\'s colour does not run out)', async () => {
        const { lights } = await start();
        lights._writeMs = 280;
        assert.strictEqual(lights._moveHold(36), 23);            // 36 writes of 0.28 s: a 10 s frame, held 23 s
        assert.strictEqual(lights._moveHold(4), 5);              // a short frame: the usual 5 s
        lights._writeMs = 2000;
        assert.strictEqual(lights._moveHold(36), 30);            // at most 30 s
        lights.stop();
    }],
    ['writes unanswered for a moment: each light gets its own colour again, no whole bus in one colour', async () => {
        const { b, lights } = await start([[0x05, 0x06, 0x07], [0x15]]);
        const look = L.cleanLook({ color: { rgb: [0, 70, 255], bright: 80 }, anim: 'solid', lights: { '0.1': { rgb: [255, 0, 0], bright: 100, anim: 'solid' } } });
        lights.show(L.sceneOf(look, Z.zoneOf, require('../../apps/szs_ambient/scenes').partOf).scene);
        await wait(300);
        const n = b.writes.length;
        b.fail = 4;
        lights._again(); lights._kick();
        lights._last.forEach((v, k) => lights._last.set(k, Object.assign({}, v, { stale: true })));
        lights.redraw();
        await wait(2600);
        const after = b.writes.slice(n).filter((w) => w.bus === 0);
        assert.strictEqual(b.fail, 0);
        assert.ok(after.length >= 3, 'written again after the 2 s pause: ' + after.length);
        assert.ok(after.every((w) => w.nad !== 0), JSON.stringify(after));
        lights.stop();
    }],
];
