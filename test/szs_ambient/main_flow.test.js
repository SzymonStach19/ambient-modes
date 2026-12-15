'use strict';
/*
 * main.js on a made-up head unit: the kit's mgu.run and Diag replaced, the car's signals sent by hand, the screen's
 * buttons pressed through the model pages.draw gets. Checks what reaches the light modules.
 */
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const Module = require('module');
const R = require('../../tools/kitpath');
const APP = path.join(R, 'apps', 'szs_ambient');
const { BUSES } = require(path.join(APP, 'lin'));

const wait = (ms) => new Promise((res) => setTimeout(res, ms));
const quiet = { info() {}, warn() {}, error() {} };

/** A body module with one light per zone kind on each bus: bus 1 dash (0x15) + footwell (0x01), bus 2 door (0x05). */
function bdc() {
    const writes = [], buses = [[0x15, 0x01], [0x05]];
    const read = (bus) => {
        const out = [0x62].concat(BUSES[bus].read);
        for (let i = 0; i < 26; i++) out.push.apply(out, buses[bus][i] ? [buses[bus][i], 0, 0, 0, 100, 0, 0, 0, 0, 0] : [0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        return out;
    };
    const reads = [];
    return {
        writes, reads,
        physical(t, sid, data) {
            if (sid === 0x22 && data[0] === 0xf1) return Promise.resolve([0x62, 0xf1, data[1], 0x0f, 0x26, 0x80]);
            if (sid === 0x22) reads.push(data[0]);
            if (sid === 0x22) return Promise.resolve(read(data[0] === BUSES[0].read[0] ? 0 : 1));
            writes.push({ bus: data[0] === BUSES[0].write[0] ? 0 : 1, nad: data[2], on: data[3], bright: data[4], rgb: [data[5], data[6], data[7]] });
            return Promise.resolve([0x6e, data[0], data[1]]);
        },
        functional() { return Promise.resolve(new Map()); },
    };
}

async function boot(opts) {
    const o = opts || {};
    const car = bdc(), handlers = {}, events = {}, values = { active: true, perProfile: !!o.perProfile }, onChange = [];
    let started = null, model = null;
    const fakeMgu = { run(app) { started = app; } };
    class FakeDiag { constructor() { this.available = true; this.error = null; } init() { return Promise.resolve(this); }
        physical(a, b, c, d, e, f) { return car.physical(a, b, c, d, e, f); } functional(a, b, c) { return car.functional(a, b, c); } }
    // fresh copies of the app's modules for each boot, with the kit's mgu and diag faked
    Object.keys(require.cache).forEach((k) => { if (k.indexOf(APP) === 0) delete require.cache[k]; });
    const real = Module._resolveFilename;
    Module._resolveFilename = function (req, parent) {
        if (req === './kit/mgu') return 'fake:mgu';
        if (req === './kit/diag') return 'fake:diag';
        return real.apply(this, arguments);
    };
    require.cache['fake:mgu'] = { id: 'fake:mgu', filename: 'fake:mgu', loaded: true, exports: fakeMgu };
    require.cache['fake:diag'] = { id: 'fake:diag', filename: 'fake:diag', loaded: true, exports: { Diag: FakeDiag } };
    const cfg = require(path.join(APP, 'config'));
    cfg.findAfterMs = 5; cfg.guestAfterMs = o.guestAfterMs || 0; cfg.othersCheckMs = 60000;
    const P = require(path.join(APP, 'pages'));
    const draw = P.draw;
    P.draw = (tab, cv, t, m) => { model = m; return draw(tab, cv, t, m); };
    require(path.join(APP, 'main'));
    Module._resolveFilename = real;
    const { Canvas } = require(path.join(R, 'kit', 'runtime', 'canvas'));
    const ctx = {
        log: quiet, dataDir: o.dir || fs.mkdtempSync(path.join(os.tmpdir(), 'szs-ambient-main-')), spec: { version: 'test' },
        theme: () => ({ accent: '#4d9fff', text: '#ffffff' }),
        canvas: (w, h) => { const cv = new Canvas(w, h); cv.own = true; cv.target = () => cv; return cv; },
        ui: { isVisible: () => true, image() {}, onVisible() {}, onFocus() {} },
        settings: { get: (k) => values[k], set: (k, v) => { values[k] = v; onChange.forEach((f) => f(k)); }, onChange: (f) => onChange.push(f) },
        signals: {
            watch(iface, inst, h) { handlers[iface + '/' + inst] = h; return Promise.resolve({ proxy: { iface } }); },
            on(p, ev, fn) { events[ev] = fn; return Promise.resolve(); },
        },
        onTab(fn) { ctx.tab = fn; },
    };
    await started.start(ctx);
    await wait(80);
    const send = (iface, inst, field, v) => handlers[iface + '/' + inst][field](v);
    return { car, ctx, values, model: () => model, send, events, dir: ctx.dataDir };
}
const FES = 'de.bmw.infotainment.drivingexcitement.FES';
const SESSION = 'de.bmw.infotainment.personalization.SessionManager';
const ACCOUNT = 'de.bmw.infotainment.personalization.UserAccount';
const CONDITION = 'de.bmw.infrastructure.VehicleCondition';
const last = (car, bus) => car.writes.filter((w) => w.bus === bus && w.on === 1).pop();
/** The light's colour, within what lights.js counts as the same (a blend may end 1-2 short of it: not written again). */
const near = (got, want, what) => assert.ok(got.every((x, i) => Math.abs(x - want[i]) < 3), (what || '') + ' ' + got + ' is not ' + want);

module.exports = [
    ['starts with the everyday colour, a PHEV mode then blends to its own', async () => {
        const h = await boot();
        near(last(h.car, 1).rgb, [0, 70, 254]);              // BMW blue
        h.send(FES, '1', 'statusFESVehicleDynamicSwitchHMI', { actualValueModeDrivingExperience: 23 });   // PHEV Sport+
        await wait(400);
        const mid = last(h.car, 1).rgb;
        assert.ok(mid[0] > 0 && mid[0] < 254, 'blending: ' + mid);
        await wait(1500);
        near(last(h.car, 1).rgb, [254, 0, 0]);               // Sport+ red
        assert.strictEqual(h.model().mode, 'sportplus');
        // 22 is no driving mode: the colour stays
        const n = h.car.writes.length;
        h.send(FES, '1', 'statusFESVehicleDynamicSwitchHMI', { actualValueModeDrivingExperience: 22 });
        await wait(100);
        assert.strictEqual(h.model().mode, 'sportplus');
        assert.ok(h.car.writes.slice(n).every((w) => w.rgb[0] === 254 || w.on === 0));
    }],
    ['the screen\'s buttons: a colour for the footwells, then Przenikanie for Hybrid', async () => {
        const h = await boot();
        const m = () => h.model();
        m().act.zone('footwell');
        await wait(20);
        m().act.color([255, 255, 255]);
        await wait(300);
        const foot = h.car.writes.filter((w) => w.bus === 0 && w.nad === 2 && w.on === 1).pop();
        assert.deepStrictEqual(foot.rgb, [254, 254, 254]);
        // Hybrid gets its own look, Przenikanie through red, orange, yellow
        m().act.editMode('hybrid');
        await wait(20);
        m().act.ownLook();
        m().act.anim('cycle');
        m().act.clearColors();
        [[255, 0, 0], [255, 80, 0], [255, 230, 0]].forEach((c) => m().act.color(c));
        await wait(20);
        assert.deepStrictEqual(m().set.modes.hybrid.colors.map((c) => c.rgb), [[255, 0, 0], [255, 80, 0], [255, 230, 0]]);
        m().act.color([255, 0, 0]);                        // the same colour again: added again (shows longer)
        await wait(20);
        assert.deepStrictEqual(m().set.modes.hybrid.colors.map((c) => c.rgb), [[255, 0, 0], [255, 80, 0], [255, 230, 0], [255, 0, 0]]);
        m().act.dropColor(3);                              // a tap on one in the cycle row takes that one out
        m().act.dropColor(1);
        await wait(20);
        assert.deepStrictEqual(m().set.modes.hybrid.colors.map((c) => c.rgb), [[255, 0, 0], [255, 230, 0]]);
        h.send(FES, '1', 'statusFESVehicleDynamicSwitchHMI', 'PHEV_HYBRID_ECO');
        await wait(300);
        assert.strictEqual(m().mode, 'hybrid');
        // every row of BMW's menu stays the same: no setting was added by editing
        assert.deepStrictEqual(Object.keys(h.values).sort(), ['active', 'perProfile']);
    }],
    ['separate colours per BMW profile, a guest uses the shared ones', async () => {
        const h = await boot({ perProfile: true });
        const m = () => h.model();
        h.send(SESSION, SESSION, 'currentUserAccountReference', { currentUserAccountReference: 'acc-1' });
        h.send(ACCOUNT, 'acc-1', 'firstName', 'Szymon');
        await wait(30);
        assert.strictEqual(m().key, 'acc-1');
        m().act.color([255, 40, 170]);                     // Szymon: pink
        await wait(300);
        near(last(h.car, 1).rgb, [254, 40, 170]);
        // another driver signs in: the shared (blue) colours copied for them, blended to
        h.events.currentUserOnChange({ currentUserAccountReference: 'acc-2' });
        await wait(1900);
        assert.strictEqual(m().key, 'acc-2');
        near(last(h.car, 1).rgb, [0, 70, 254]);
        // a guest
        h.send(ACCOUNT, 'acc-2', 'type', 'GUEST');
        await wait(30);
        assert.strictEqual(m().key, 'shared');
        // back to Szymon: pink again, kept in looks.json
        h.events.currentUserOnChange('acc-1');
        await wait(1900);
        near(last(h.car, 1).rgb, [254, 40, 170]);
        const saved = JSON.parse(fs.readFileSync(path.join(h.dir, 'looks.json'), 'utf8'));
        assert.strictEqual(saved.profiles['acc-1'].name, 'Szymon');
        // the option off: everybody the shared colours
        h.ctx.settings.set('perProfile', false);
        await wait(30);
        assert.strictEqual(m().key, 'shared');
    }],
    ['switched off in the settings: the car\'s own colour, nothing more written', async () => {
        const h = await boot();
        h.ctx.settings.set('active', false);
        await wait(100);
        assert.ok(h.car.writes.some((w) => w.nad === 0 && w.on === 0));
        const n = h.car.writes.filter((w) => w.on === 1).length;
        h.send(FES, '1', 'statusFESVehicleDynamicSwitchHMI', 2);
        await wait(200);
        assert.strictEqual(h.car.writes.filter((w) => w.on === 1).length, n);
        assert.ok(h.model().notice);
    }],
    ['locked and left: every bus given back and nothing written; unlocked: the colour back', async () => {
        const h = await boot();
        near(last(h.car, 1).rgb, [0, 70, 254]);
        h.send(CONDITION, '1', 'VehicleCondition', { statusConditionVehicle: 'PARKEN_BN_NIO' });
        await wait(150);
        assert.ok(h.car.writes.some((w) => w.bus === 0 && w.nad === 0 && w.on === 0));
        assert.ok(h.car.writes.some((w) => w.bus === 1 && w.nad === 0 && w.on === 0));
        const n = h.car.writes.filter((w) => w.on === 1).length;
        // a mode change while away writes nothing either
        h.send(FES, '1', 'statusFESVehicleDynamicSwitchHMI', 23);
        await wait(300);
        assert.strictEqual(h.car.writes.filter((w) => w.on === 1).length, n);
        assert.ok(h.model().notice);
        // someone gets in: the colour of the mode the car is in comes back
        h.send(CONDITION, '1', 'vehicleConditionNoCrc', { statusConditionVehicle: 'WOHNEN' });
        await wait(200);
        near(last(h.car, 1).rgb, [254, 0, 0]);
    }],
    ['lines and lit trim apart, one light on its own, a preset saved and put back', async () => {
        const h = await boot();
        const m = () => h.model();
        // the last colour a light got: written to it, or to its whole bus (NAD 0)
        const at = (bus, nad) => h.car.writes.filter((w) => w.bus === bus && (w.nad === nad || w.nad === 0) && w.on === 1).pop();
        // the whole cabin's lit trim (the footwell, a lower light) green; the dash line (upper) stays blue
        m().act.part('lower');
        await wait(20);
        m().act.color([0, 255, 60]);
        await wait(300);
        near(at(0, 2).rgb, [0, 254, 60], 'footwell');
        near(at(0, 1).rgb, [0, 70, 254], 'dash line');
        assert.deepStrictEqual(m().set.base.zones['all:lower'].rgb, [0, 255, 60]);
        // the door line alone red, by a tap on it in the cabin
        m().act.light('1.1');
        await wait(20);
        assert.strictEqual(m().zone, 'light:1.1');
        m().act.color([255, 0, 0]);
        await wait(300);
        near(at(1, 1).rgb, [254, 0, 0], 'door line');
        near(at(0, 1).rgb, [0, 70, 254], 'dash line still');
        // saved as a preset, everything made white, the preset put back
        m().act.presetSave();
        await wait(20);
        assert.strictEqual(m().set.presets.length, 1);
        assert.strictEqual(m().set.presets[0].name, 'Zestaw 1');
        m().act.zoneReset();                               // the door line back to the rest
        m().act.light('1.1');                              // a second tap: back to the zone listed (the whole cabin)
        await wait(20);
        assert.strictEqual(m().zone, 'all');
        m().act.zone('front');                             // from the front doors' list: back to the front doors
        m().act.light('1.1'); m().act.light('1.1');
        await wait(20);
        assert.strictEqual(m().zone, 'front');
        m().act.zone('all');
        assert.strictEqual(m().set.base.lights['1.1'], undefined);
        m().act.presetUse(0);
        await wait(1900);
        assert.deepStrictEqual(m().set.base.lights['1.1'].rgb, [255, 0, 0]);
        near(at(1, 1).rgb, [254, 0, 0], 'door line from the preset');
        // saving while editing a mode that has no look of its own does not give it one
        m().act.edit('sportind');
        m().act.presetSave();
        await wait(20);
        assert.strictEqual(m().set.modes.sportind, null);
        assert.strictEqual(m().set.presets.length, 2);
        m().act.presetDrop(1);
        m().act.presetDrop(0);
        await wait(20);
        assert.strictEqual(m().set.presets.length, 0);
    }],
    ['the front doors cycle on their own while the dash stays blue; one look always ignores the driving mode', async () => {
        const h = await boot();
        const m = () => h.model();
        m().act.zone('front');
        m().act.anim('cycle');
        // the cycle starts empty: the cabin's blue does not creep in
        m().act.color([0, 255, 0]);
        await wait(20);
        assert.deepStrictEqual(m().set.base.zones.front.colors.map((c) => c.rgb), [[0, 255, 0]]);
        m().act.color([255, 255, 0]);
        await wait(20);
        const fr = m().set.base.zones.front;
        assert.strictEqual(fr.anim, 'cycle');
        assert.deepStrictEqual(fr.colors.map((c) => c.rgb), [[0, 255, 0], [255, 255, 0]]);
        assert.strictEqual(m().set.base.anim, 'solid');
        assert.strictEqual(m().paint.anim, 'cycle');
        await wait(600);
        const doorRgb = new Set(h.car.writes.filter((w) => w.bus === 1 && w.on === 1).slice(-6).map((w) => w.rgb.join(',')));
        assert.ok(doorRgb.size > 1, 'the door changes: ' + Array.from(doorRgb).join(' '));
        const dash = h.car.writes.filter((w) => w.bus === 0 && (w.nad === 1 || w.nad === 0) && w.on === 1).pop();
        near(dash.rgb, [0, 70, 254], 'dash');
        // up to 8 colours in a cycle
        [[255, 0, 0], [0, 255, 0], [0, 255, 255], [255, 0, 255], [255, 128, 0], [128, 0, 255], [255, 255, 255], [0, 0, 255]].forEach((c) => m().act.color(c));
        await wait(20);
        assert.strictEqual(m().set.base.zones.front.colors.length, 8);
        // one look always: Sport+ shows everyday's colours
        m().act.zone('all');
        m().act.modesOn(false);
        await wait(20);
        assert.strictEqual(m().set.modesOn, false);
        h.send(FES, '1', 'statusFESVehicleDynamicSwitchHMI', 23);
        await wait(300);
        assert.strictEqual(m().mode, 'sportplus');
        near(h.car.writes.filter((w) => w.bus === 0 && (w.nad === 1 || w.nad === 0) && w.on === 1).pop().rgb, [0, 70, 254], 'still everyday');
        m().act.modesOn(true);
        await wait(1900);
        near(h.car.writes.filter((w) => w.bus === 0 && (w.nad === 1 || w.nad === 0) && w.on === 1).pop().rgb, [254, 0, 0], 'Sport+ red');
    }],
    ['ALL, LINES and GLOW stay in step; a zone cycling by the cabin starts its own cycle without the cabin colour', async () => {
        const h = await boot();
        const m = () => h.model();
        m().act.zone('front');
        m().act.part('lower');
        m().act.color([255, 0, 0]);                         // the doors' glow red
        m().act.part('upper');
        m().act.color([0, 0, 255]);                         // their lines blue
        m().act.part('all');
        m().act.color([0, 255, 0]);                         // all of the doors green: the lines and the glow too
        await wait(20);
        const z = m().set.base.zones;
        assert.deepStrictEqual([z.front.rgb, z['front:upper'].rgb, z['front:lower'].rgb], [[0, 255, 0], [0, 255, 0], [0, 255, 0]]);
        m().act.anim('breathing');                          // an effect on all: the parts breathe too
        m().act.bright(40);
        await wait(20);
        const z2 = m().set.base.zones;
        assert.deepStrictEqual([z2.front.anim, z2['front:upper'].anim, z2['front:lower'].anim], ['breathing', 'breathing', 'breathing']);
        assert.strictEqual(m().set.base.zones['front:lower'].bright, 40);
        // the whole cabin cycling orange-red: the dash, tapped green while cycling, cycles green only
        m().act.zone('all');
        m().act.anim('cycle');
        m().act.color([255, 128, 0]);
        m().act.color([255, 0, 0]);
        m().act.zone('dash');
        m().act.color([0, 255, 0]);
        await wait(20);
        assert.deepStrictEqual(m().set.base.zones.dash.colors.map((c) => c.rgb), [[0, 255, 0]]);
        assert.deepStrictEqual(m().set.base.colors.map((c) => c.rgb), [[255, 128, 0], [255, 0, 0]]);
    }],
    ['WHOLE CABIN changes everything: zones and single lights with colours of their own too, BMW colour and back', async () => {
        const h = await boot();
        const m = () => h.model();
        const at = (bus, nad) => h.car.writes.filter((w) => w.bus === bus && (w.nad === nad || w.nad === 0) && w.on === 1).pop();
        m().act.zone('dash'); m().act.color([255, 0, 0]);          // the dash red
        m().act.light('1.1'); m().act.color([0, 255, 0]);          // one light green
        m().act.zone('all');
        m().act.carColor();                                       // the whole cabin: BMW's own colour, the dash and the light too
        await wait(20);
        assert.strictEqual(m().set.base.zones.dash, 'car');
        assert.strictEqual(m().set.base.lights['1.1'], 'car');
        m().act.color([255, 255, 255]);                           // and white: everything white
        await wait(600);
        const b = m().set.base;
        assert.deepStrictEqual([b.color.rgb, b.zones.dash.rgb, b.lights['1.1'].rgb], [[255, 255, 255], [255, 255, 255], [255, 255, 255]]);
        near(at(1, 1).rgb, [254, 254, 254], 'the light');
        near(at(0, 1).rgb, [254, 254, 254], 'the dash');
    }],
    ['POWER: the lights go toward the power colour smoothly as the car pulls, and back when it does not', async () => {
        const h = await boot();
        const m = () => h.model();
        const EFF2 = 'de.bmw.infotainment.drivingexcitement.Efficiencytainment2';
        const needle = (d, r) => h.send(EFF2, '1', 'statusPowerRelativHybrid', { displayActualValuePowerRelativeDrivingElectric: d, displayActualValuePowerRelativeRecuperation: r });
        m().act.view('power');
        assert.strictEqual(m().power.on, false);
        m().act.powerColor([255, 0, 0]);                         // a power colour picked: POWER on (EVERYDAY's)
        await wait(20);
        assert.strictEqual(m().set.base.power.on, true);
        assert.strictEqual(m().power.on, true);
        const dash = () => h.car.writes.filter((w) => w.bus === 0 && (w.nad === 1 || w.nad === 0) && w.on === 1).pop();
        const t0 = Date.now();
        while (Date.now() - t0 < 1500) { needle(80, 0); await wait(200); }    // full power for 1.5 s
        const mid = dash().rgb;
        assert.ok(mid[0] > 80 && mid[2] < 250, 'on its way to red: ' + mid);
        assert.ok(m().powerNow > 0.5 && m().powerNow < 1, 'smooth, not at once: ' + m().powerNow);
        const t1 = Date.now();
        while (Date.now() - t1 < 9000) { needle(0, 0); await wait(200); }     // cruising again: back slowly
        assert.strictEqual(m().powerNow, 0);
        await wait(600);
        const back = dash().rgb;
        assert.ok(back[0] < 10 && back[2] > 240, 'back to the look: ' + back);
        // a needle "drive and recuperation at once" (the signal not filled) is no value
        needle(15, 15);
        await wait(400);
        assert.strictEqual(m().kw, 0);
        // the engine running: compared with the whole car's 290 kW (the e-motor's 66 kW alone is not near it)
        const FESI = 'de.bmw.infotainment.drivingexcitement.FES', CDSI = 'de.bmw.infotainment.vehicle.CDS';
        const engine = (nm, rpm) => { h.send(FESI, '1', 'statusActualValueTorque2', { actualValueTorqueCrankshaft: (nm + 1023.5) / 0.5 }); h.send(CDSI, '1', 'statusEngineSpeed2', { actualValueRPMEngineCrankshaft: rpm * 4 }); };
        const t2 = Date.now();
        while (Date.now() - t2 < 1200) { needle(10, 0); engine(20, 1500); await wait(200); }   // 8 + 3 kW
        assert.strictEqual(m().maxKw, 290);
        assert.strictEqual(m().powerNow, 0, 'cruising on the engine: nothing');
        const t3 = Date.now();
        while (Date.now() - t3 < 1500) { needle(80, 0); engine(600, 3500); await wait(200); }   // 220 + 66 kW
        assert.ok(m().kw > 270 && m().powerNow > 0.5, m().kw + ' kW, light ' + m().powerNow);
        m().act.powerOn(false);
        await wait(20);
        assert.strictEqual(m().set.base.power.on, false);
        // it is the look's: Sport+ has its own (red at first, off)
        m().act.powerOn(true);
        m().act.edit('sportplus');
        await wait(20);
        assert.strictEqual(m().power.on, false);
        assert.strictEqual(m().set.base.power.on, true);
    }],
    ['a start before the profile is known: the last driver\'s look (ONE LOOK), not the shared one by mode', async () => {
        const ME = 'de.bmw.infotainment.personalization.UserAccountManager.i02', GUEST = 'de.bmw.infotainment.personalization.UserAccountManager.guest';
        const a = await boot({ perProfile: true });
        a.send(SESSION, SESSION, 'currentUserAccountReference', ME);
        await wait(20);
        a.model().act.modesOn(false);
        a.model().act.color([255, 80, 0]);
        await wait(20);
        a.send(SESSION, SESSION, 'currentUserAccountReference', GUEST);      // the car signs the guest in as it is left
        await wait(50);
        assert.strictEqual(a.model().set.modesOn, true, 'the guest has the shared colours');
        const b = await boot({ perProfile: true, dir: a.dir });
        b.send(FES, '1', 'statusFESVehicleDynamicSwitchHMI', { actualValueModeDrivingExperience: 23 });   // Sport+, no profile yet
        await wait(300);
        assert.strictEqual(b.model().set.modesOn, false);
        const on = b.car.writes.filter((w) => w.on === 1);
        assert.ok(on.length && on.every((w) => w.rgb[0] === 254 && w.rgb[1] === 80 && w.rgb[2] === 0), JSON.stringify(on.slice(0, 4)));
        b.send(SESSION, SESSION, 'currentUserAccountReference', ME);
        await wait(50);
        assert.strictEqual(b.model().set.modesOn, false);
    }],
    ['the guest signed in for a moment (the welcome screen): the driver\'s look stays; for good: the shared one', async () => {
        const ME = 'de.bmw.infotainment.personalization.UserAccountManager.i02', GUEST = 'de.bmw.infotainment.personalization.UserAccountManager.guest';
        const h = await boot({ perProfile: true, guestAfterMs: 300 });
        h.send(SESSION, SESSION, 'currentUserAccountReference', ME);
        await wait(20);
        h.model().act.modesOn(false);
        h.send(SESSION, SESSION, 'currentUserAccountReference', GUEST);
        await wait(100);
        assert.strictEqual(h.model().set.modesOn, false);
        await wait(400);
        assert.strictEqual(h.model().set.modesOn, true);
    }],
    ['the lights read once: the next start writes the colours at once and reads nothing', async () => {
        const a = await boot();
        assert.ok(a.car.reads.length >= 2);
        const b = await boot({ dir: a.dir });
        await wait(100);
        assert.strictEqual(b.car.reads.length, 0);
        assert.ok(b.car.writes.some((w) => w.bus === 0) && b.car.writes.some((w) => w.bus === 1));
    }],
    ['a whole drive as the guest in Hybrid: one steady colour from the first sign-in on', async () => {
        const ME = 'de.bmw.infotainment.personalization.UserAccountManager.i02', GUEST = 'de.bmw.infotainment.personalization.UserAccountManager.guest';
        const a = await boot({ perProfile: true });
        a.send(SESSION, SESSION, 'currentUserAccountReference', ME);
        await wait(20);
        a.model().act.modesOn(false);
        a.model().act.color([255, 80, 0]);
        await wait(20);
        const h = await boot({ perProfile: true, dir: a.dir, guestAfterMs: 1500 });
        h.send(SESSION, SESSION, 'currentUserAccountReference', GUEST);      // the guest from the start: no driver before
        h.send(ACCOUNT, GUEST, 'name', 'Guest');
        await wait(1900);                                                    // (the blend from the driver's look)
        const n = h.car.writes.length, mode = (v) => h.send(FES, '1', 'statusFESVehicleDynamicSwitchHMI', { actualValueModeDrivingExperience: v });
        const EFF2 = 'de.bmw.infotainment.drivingexcitement.Efficiencytainment2', CDSI = 'de.bmw.infotainment.vehicle.CDS';
        const names = ['PHEV_HYBRID_ECO', 'PHEV_HYBRID_COMFORT', 'PHEV_BATTERYCONTROL', 'SIGNAL_UNBEFUELLT', 'PHEV_HYBRID_STANDARD'];
        for (let i = 0; i < 20; i++) {
            mode(names[i % names.length]);
            h.send(SESSION, SESSION, 'currentUserAccountReference', GUEST);  // read again, as every 30 s
            h.send(EFF2, '1', 'statusPowerRelativHybrid', { displayActualValuePowerRelativeDrivingElectric: 100, displayActualValuePowerRelativeRecuperation: 0 });
            h.send(FES, '1', 'statusActualValueTorque2', { actualValueTorqueCrankshaft: 3000 });
            h.send(CDSI, '1', 'statusEngineSpeed2', { actualValueRPMEngineCrankshaft: 16000 });
            await wait(100);
        }
        h.model().act.view('look');
        await wait(300);
        const odd = h.car.writes.slice(n).filter((w) => w.on !== 1 || Math.abs(w.rgb[0]) > 2 || Math.abs(w.rgb[1] - 70) > 2 || w.rgb[2] < 252);
        assert.deepStrictEqual(odd.slice(0, 3), [], 'a change of colour');
        assert.strictEqual(h.model().set.modesOn, true);
    }],
];
