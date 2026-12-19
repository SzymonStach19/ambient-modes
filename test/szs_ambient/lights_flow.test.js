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

/**
 * The lights on a clock 20 times as fast, over a body module that keeps each light's colour for its hold: one write takes 200 ms,
 * and between away[0] and away[1] the gateway turns every one away, 1.1 s later (the retries), as diag.js tells it.
 */
function at20() {
    const FAST = 20, real = global.setTimeout, t0 = Date.now();
    global.setTimeout = (f, ms) => real(f, (ms || 0) / FAST);
    const c = { away: [], writes: [], until: new Map(), now: () => (Date.now() - t0) * FAST, sleep: (ms) => new Promise((res) => real(res, ms / FAST)), end() { global.setTimeout = real; } };
    const known = [];                // 36 lights, as many as an X5 G05 has
    for (let i = 0; i < 36; i++) known.push({ bus: i % 2, nad: (i >> 1) + 1, name: 'light ' + (i % 2 + 1) + '.' + ((i >> 1) + 1), part: 'upper', x: i % 2, y: i / 36 });
    const physical = async (t, sid, data) => {
        if (c.now() >= c.away[0] && c.now() < c.away[1]) { await c.sleep(1100); throw new Error('transport refused: APP_REQUEST_TEMPORARILY_NOT_ACCEPTED'); }
        await c.sleep(200);
        const bus = data[0] === BUSES[0].write[0] ? 0 : 1;
        c.writes.push({ t: c.now(), bus, nad: data[2] });
        known.forEach((l) => { if (l.bus === bus && (l.nad === data[2] || data[2] === 0)) { if (!data[3]) c.until.delete(l); else c.until.set(l, c.now() + data[8] * 1000); } });
        return [0x6e, data[0], data[1]];
    };
    c.ours = () => known.filter((l) => c.until.has(l) && c.until.get(l) > c.now());
    c.fallen = () => known.filter((l) => !c.until.has(l) || c.until.get(l) <= c.now()).map((l) => l.name);
    return { c, lights: new Lights({ diag: { physical }, log: quiet, known, now: c.now }) };
}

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
        await wait(7000);                                    // (a moving light's colour is renewed every 3 s)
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
    ['a moving look\'s hold lasts two frames and 30 s more (a gateway that takes nothing), at most 60 s', async () => {
        const { lights } = await start();
        lights._writeMs = 280;
        assert.strictEqual(lights._moveHold(36), 51);            // 36 writes of 0.28 s: a 10 s frame
        assert.strictEqual(lights._moveHold(4), 33);
        lights._writeMs = 2000;
        assert.strictEqual(lights._moveHold(36), 60);
        lights.stop();
    }],
    ['the gateway turns everything away for 21 s: no light falls back to the car\'s colour, the look goes on soon after', async () => {
        const { c, lights } = at20(), colors = [{ rgb: [255, 0, 0], bright: 80 }, { rgb: [0, 0, 255], bright: 80 }];
        try {
            const own = (l) => ({ rgb: [l.nad * 12, 0, l.bus * 200], bright: 80 }), one = { upper: colors[0], lower: colors[0], speed: 2 };
            // the whole cabin in one moving colour; every light in its own, one write each
            for (const scene of [{ kind: 'cycle', colors }, { kind: 'breathing', pick: own }]) {
                c.away = [];
                const kind = scene.kind;
                lights.show(Object.assign(scene, one));
                await c.sleep(25000);
                const from = c.now(), till = from + 21000;
                c.away = [from, till];
                while (c.now() < till + 12000) {
                    assert.deepStrictEqual(c.fallen(), [], kind + ': ' + Math.round((c.now() - from) / 1000) + ' s after the first refusal');
                    await c.sleep(300);
                }
                const next = c.writes.filter((w) => w.t > till)[0].t - till;
                assert.ok(next <= 4500, kind + ': written again after ' + next + ' ms');
            }
        } finally { lights.stop(); c.end(); }
    }],
    ['given back while the gateway turns everything away: still given back, not left to run out', async () => {
        const { c, lights } = at20();
        try {
            lights.show({ kind: 'breathing', upper: { rgb: [255, 0, 0], bright: 80 }, lower: { rgb: [255, 0, 0], bright: 80 }, speed: 2 });
            await c.sleep(3000);
            assert.strictEqual(c.ours().length, 36);
            c.away = [c.now(), c.now() + 12000];
            lights.carColour();
            await c.sleep(17000);
            assert.strictEqual(c.ours().length, 0);
        } finally { lights.stop(); c.end(); }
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
