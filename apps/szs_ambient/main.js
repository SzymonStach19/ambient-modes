'use strict';
/**
 * Ambient (szs_ambient) - the interior ambient light in any colour, by zone, with a look for every driving mode
 * (plug-in hybrid modes included) and, optionally, separate colours for every BMW driver profile.
 *
 * - The driving mode: FES statusFESVehicleDynamicSwitchHMI (drive.js decodes every number and name, PHEV too).
 * - The driver profile: personalization.SessionManager / UserAccount (profiles.js), as eco-quest reads it.
 * - What to show: looks.js (looks.json in the data folder), a change from one look to the next blends in 1.5 s.
 * - The light: lights.js drives the body controller's LIN light modules (any colour) through gate.js, which lets
 *   only the light reads and colour writes through. A colour holds 60 s and is renewed; when the app stops the
 *   modules go back to the car's own colour by themselves.
 * - IterioDev's Ambient Light (Comfort tool) writing the same lights: this app stands aside and says so (others.js).
 * Runs from the platform's start (autostart): the colours follow the driving mode with the screen closed.
 * Every callback goes through guard(): nothing may throw out (three app crashes in ~33 s wipe every app). Node 8.
 */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const { Diag } = require('./kit/diag');
const cfg = require('./config');
const D = require('./drive');
const Z = require('./zones');
const S = require('./scenes');
const P = require('./pages');
const { powerOf, createLooks, lookFor, sceneOf, colourOf, cabinPaint, slotPaint, lightId, blendTo, MAX_COLORS, MAX_PRESETS } = require('./looks');
const { createProfile } = require('./profiles');
const { othersWrite } = require('./others');
const { gate } = require('./gate');
const { createAway } = require('./away');
const { Lights } = require('./lights');
const { sample } = require('./lin');

const FES = 'de.bmw.infotainment.drivingexcitement.FES';
const SESSION = 'de.bmw.infotainment.personalization.SessionManager';
const ACCOUNT = 'de.bmw.infotainment.personalization.UserAccount';
const CONDITION = 'de.bmw.infrastructure.VehicleCondition', LIFECYCLE = 'de.bmw.infotainment.lifecycle.lifecycle.Lifecycle';
const VEHICLE2 = 'de.bmw.infotainment.vehicle.Vehicle2';
const EFF2 = 'de.bmw.infotainment.drivingexcitement.Efficiencytainment2';
const CDS = 'de.bmw.infotainment.vehicle.CDS';
const copy = (x) => JSON.parse(JSON.stringify(x));

mgu.run({
    async start(ctx) {
        const { ui, settings, log } = ctx;
        const guard = (name, fn) => function () {
            try { return fn.apply(this, arguments); } catch (e) { log.error('error in ' + name + ': ' + (e && e.stack || e)); return undefined; }
        };
        try {
            const dir = ctx.dataDir || null;
            const looks = createLooks({ file: dir ? path.join(dir, 'looks.json') : null, log });
            const knownFile = dir ? path.join(dir, 'lights.json') : null;
            let known = { lights: [], readFails: 0 };
            try { if (knownFile && fs.existsSync(knownFile)) known = Object.assign(known, JSON.parse(fs.readFileSync(knownFile, 'utf8'))); } catch (e) { log.warn('lights.json not read: ' + e.message); }
            const saveKnown = () => {
                if (!knownFile) return;
                try { fs.writeFileSync(knownFile + '.tmp', JSON.stringify(known)); fs.renameSync(knownFile + '.tmp', knownFile); } catch (e) { log.warn('lights.json not saved: ' + e.message); }
            };

            /* ---------- state ---------- */
            let mode = null, phev = false, othersOn = false;
            const away = createAway({ idleMs: cfg.idleMs });
            const prof = createProfile();
            const ui0 = { tab: 0, view: 'look', edit: 'base', zone: 'all', part: 'all', page: 0, list: 'all' };
            const get = (k) => settings.get(k);
            // (until the car says who is signed in: the driver of last time, not the shared colours)
            let guestAt = 0;
            const key = () => {
                let p = prof.current();
                // (and while the guest is signed in only for a moment, as the car does at the welcome screen)
                if (!p || (p.guest && known.profile && Date.now() - guestAt < cfg.guestAfterMs)) p = { id: known.profile, guest: false };
                return looks.keyFor(get('perProfile') === true, p.id, p.guest);
            };
            const modesList = () => (phev || cfg.phevByDefault ? D.KIND_MODES.phev : D.KIND_MODES.ice);

            /* ---------- the light modules ---------- */
            const diag = await new Diag(ctx.signals, log).init();
            diag.quiet = true;            // every colour write would be a log line
            const link = gate(diag);
            const lights = new Lights({ diag: link, log, known: known.lights, writeFirst: (known.readFails || 0) >= cfg.readFailsForBlind });
            lights.on('found', guard('found', (list) => {
                known.lights = list.map((l) => ({ bus: l.bus, nad: l.nad, loc: l.loc, name: l.name, part: l.part, x: l.x, y: l.y, x2: l.x2, y2: l.y2, blind: !!l.blind }));
                saveKnown(); applied = null; apply(false); changed();
            }));
            lights.on('change', guard('lights change', changed));
            let finds = 0;
            const find = guard('find', () => {
                finds++;
                // the gateway takes one request at a time: the colours wait for the read (both at once only got each
                // other refused, for up to 30 s after the start)
                lights.hold('read', true).then(() => lights.find()).then(guard('found done', () => {
                    lights.hold('read', false);
                    if (lights.readFull) known.full = true;
                    known.readFails = lights.readFail ? (known.readFails || 0) + 1 : lights.lights.length && !lights.blind ? 0 : known.readFails || 0;
                    saveKnown();
                    log.info('lights: ' + lights.lights.length + ' (' + lights.state + ')' + (lights.blind ? ', one colour per bus' : ''));
                }), (e) => { lights.hold('read', false); log.warn('lights: ' + e); });
            });
            // the car's lights don't change: once every bus has been read, a start writes the colours and reads nothing
            if (known.full && lights.lights.length && !lights.blind) log.info('lights: ' + lights.lights.length + ' known, not read again');
            else setTimeout(find, lights.lights.length ? cfg.findKnownMs : cfg.findAfterMs);
            // none found (the body module asleep at start): looked for again a few times
            setInterval(guard('find again', () => { if (lights.state === 'none' && finds < cfg.findTries && !away.away()) find(); }), cfg.findAgainMs);

            /* ---------- putting the look on ---------- */
            let applied = null;           // what was put on last (JSON), so the same look is not written again
            function apply(blend) {
                const set = looks.set(key()), look = lookFor(set, mode);
                const want = get('active') === false ? 'off' : othersOn ? 'others' : away.away() ? 'away' : JSON.stringify(look);
                if (want === applied) return;
                const first = applied === null;
                applied = want;
                if (want === 'off' || want === 'others' || want === 'away') {
                    lights.carOwn('zones', null);
                    lights.carColour();
                    log.info('ambient: the car\'s own colour (' + (want === 'off' ? 'switched off in the settings' : want === 'away' ? 'the car is left: ' + away.why()
                        : 'another app writes the lights') + ')');
                    return;
                }
                const sc = sceneOf(look, Z.zoneOf, S.partOf);
                const carZones = sc.carZones;
                lights.carOwn('zones', sc.car);
                if (!sc.scene) { lights.carColour(); log.info('ambient: the car\'s own colour'); return; }
                // the change blends from what each light shows now (a still look only: a moving one goes on at once)
                let next = sc.scene;
                if (blend && !first && lights.scene && !S.moves(lights.scene) && cfg.blendOnChange) {
                    const snap = new Map();
                    lights.lights.forEach((l) => snap.set(l, lights.at(l)));
                    if (lights.lights.some((l) => snap.get(l))) next = blendTo(sc.scene, (l) => snap.get(l));
                }
                lights.show(next);
                log.info('ambient: ' + (mode ? D.NAMES[mode] : 'no mode yet') + ', ' + (key() === 'shared' ? 'shared colours' : 'profile ' + key()) + ', ' + look.anim +
                    (look.color ? ' ' + P.hexOf(look.color.rgb) + ' ' + look.color.bright + '%' : ' car colour') + (carZones.length ? ', car zones ' + carZones.join(' ') : ''));
            }

            /* ---------- the driving mode (and the engine's torque, for POWER) ---------- */
            const seenRaw = [];
            // POWER's values: the eDRIVE needle (%), the engine's torque (Nm) and revs, when each came; the light (f)
            const pw = { drive: 0, recup: 0, at: 0, nm: null, nmAt: 0, rpm: null, rpmAt: 0, f: 0, kw: 0, seen: false, maxKw: 0, maxD: 0, logAt: 0 };
            ctx.signals.watch(FES, '1', { statusActualValueTorque2: guard('torque', (v) => {
                // 12 bit, 0.5 Nm a bit, 0 Nm at 2047 (below: engine braking, as 0), 4095 and up: no value (kit car.js)
                const raw = v && typeof v === 'object' ? v.actualValueTorqueCrankshaft : v;
                if (typeof raw !== 'number' || raw >= 4095) return;
                pw.nm = Math.max(0, raw * 0.5 - 1023.5); pw.nmAt = Date.now();
            }), statusFESVehicleDynamicSwitchHMI: guard('driving mode', (v) => {
                const raw = v && typeof v === 'object' ? v.actualValueModeDrivingExperience : v;
                if (seenRaw.length < 30 && seenRaw.indexOf(String(raw)) < 0) { seenRaw.push(String(raw)); log.info('driving mode: the car sends ' + JSON.stringify(raw)); }
                const got = D.modeOf(v);
                if (!got) return;                          // not a driving mode (0, 22, 255, unknown): the light stays
                if (got.phev && !phev) { phev = true; log.info('driving mode: a plug-in hybrid'); }
                if (got.mode === mode) return;
                mode = got.mode;
                log.info('driving mode: ' + D.NAMES[mode]);
                apply(true); changed();
            }) }, log).then(guard('fes', (s) => { if (s.error) log.warn('driving mode: ' + s.error); }), (e) => log.warn('driving mode: ' + e));

            /* ---------- the driver profile ---------- */
            const asked = {};
            function readName(id) {
                if (!id || asked[id]) return;
                asked[id] = true;
                const onName = (which) => guard('profile ' + which, (v) => {
                    if (prof.named(id, which, v)) profileChanged('name');
                });
                const onType = guard('profile type', (v) => { if (prof.typed(id, v)) profileChanged('type'); });
                ctx.signals.watch(ACCOUNT, id, { name: onName('name'), firstName: onName('firstName'), type: onType }, log)
                    .then(guard('account', (s) => { if (s.error) log.warn('profiles: UserAccount ' + id + ': ' + s.error); }), (e) => log.warn('profiles: ' + e));
            }
            function profileChanged(why) {
                const p = prof.current();
                if (!p) return;
                log.info('profiles: ' + why + ': ' + p.id + (p.name ? ' (' + p.name + ')' : '') + (p.guest ? ', Gość' : ''));
                if (!p.guest && known.profile !== p.id) { known.profile = p.id; saveKnown(); }
                const k = key();
                if (k !== 'shared') { looks.set(k); if (p.name) looks.name(k, p.name); }
                apply(true); changed();
            }
            const onProfile = guard('profile', (v) => {
                const before = prof.current();
                if (prof.seen(v)) {
                    // (only after a driver: the guest signed in from the start is the one driving, the shared look at once)
                    if (before && !before.guest && prof.current().guest) { guestAt = Date.now(); setTimeout(guard('guest', () => { apply(true); changed(); }), cfg.guestAfterMs + 50); }
                    readName(prof.current().id); profileChanged('signed in'); }
            });
            ctx.signals.watch(SESSION, SESSION, { currentUserAccountReference: onProfile }, log, { pollMs: 30000 }).then(guard('session', (s) => {
                log.info('profiles: SessionManager ' + (s.error ? 'error: ' + s.error : 'subscribed'));
                if (s.proxy) ctx.signals.on(s.proxy, 'currentUserOnChange', onProfile, log).catch((e) => log.warn('profiles: currentUserOnChange: ' + e));
            }), (e) => log.warn('profiles: ' + e));

            /* ---------- the car parked and left: the light back to the car, nothing written (away.js) ---------- */
            const awayChanged = (why) => { log.info('vehicle state: ' + why + ' -> ' + (away.away() ? 'left (' + away.why() + ')' : 'in use')); apply(false); changed(); };
            ctx.signals.watch(CONDITION, '1', {
                VehicleCondition: guard('condition', (v) => { if (away.condition(v)) awayChanged('state ' + away.state()); }),
                vehicleConditionNoCrc: guard('condition', (v) => { if (away.condition(v)) awayChanged('state ' + away.state()); }),
            }, log).then(guard('condition watch', (s) => { if (s.error) log.warn('vehicle state: ' + s.error); }), (e) => log.warn('vehicle state: ' + e));
            ctx.signals.watch(LIFECYCLE, 'Front', { powerStateDetailed: guard('power', (v) => { if (away.power(v)) awayChanged('head unit ' + JSON.stringify(v)); }) }, log)
                .then(guard('power watch', (s) => { if (s.error) log.warn('power mode: ' + s.error); }), (e) => log.warn('power mode: ' + e));
            // driven (a car that never says its state: moving or the app used is "in use")
            ctx.signals.watch(VEHICLE2, '1', { statusCarSpeed2: guard('speed', (v) => {
                const k = v && v.speedVehicleCentreOfGravity;
                if (typeof k === 'number' && k !== 65535 && k * 0.015625 > 1 && k * 0.015625 < 400 && away.active()) awayChanged('driving');
            }) }, log).then(guard('speed watch', (s) => { if (s.error) log.warn('speed: ' + s.error); }), (e) => log.warn('speed: ' + e));
            setInterval(guard('idle', () => { if (away.tick()) awayChanged('not driven nor used for ' + cfg.idleMs / 60000 + ' min'); }), 30000);
            const used = () => { if (away.active()) awayChanged('the app used'); };

            /* ---------- POWER: toward the power colour as the car pulls ---------- */
            // the eDRIVE needle: { displayActualValuePowerRelativeDrivingElectric (% drive), ...Recuperation (% charge) },
            // the value itself or in the first record of a list; 255 no value
            const needleOf = (x) => {
                let r = x && typeof x === 'object' ? x : null;
                if (r && r.displayActualValuePowerRelativeDrivingElectric === undefined) {
                    const k = Object.keys(r).filter((q) => Array.isArray(r[q]) && r[q][0] && typeof r[q][0] === 'object')[0];
                    r = k ? r[k][0] : null;
                }
                if (!r) return null;
                const d = r.displayActualValuePowerRelativeDrivingElectric, c = r.displayActualValuePowerRelativeRecuperation;
                if (typeof d !== 'number' || typeof c !== 'number' || d < 0 || c < 0 || d > 254 || c > 254) return null;
                if (d > 0 && c > 0) return null;          // both at once (seen parked, the signal not filled): no value
                return { drive: Math.min(d, 100), recup: Math.min(c, 100) };
            };
            ctx.signals.watch(CDS, '1', { statusEngineSpeed2: guard('revs', (v) => {
                const raw = v && typeof v === 'object' ? v.actualValueRPMEngineCrankshaft : v;
                if (typeof raw !== 'number' || raw >= 65535) return;
                pw.rpm = raw * 0.25; pw.rpmAt = Date.now();
            }) }, log).then(guard('revs watch', (s) => { if (s.error) log.warn('revs: ' + s.error); }), (e) => log.warn('revs: ' + e));
            ctx.signals.watch(EFF2, '1', { statusPowerRelativHybrid: guard('power', (x) => {
                if (!pw.seen) { pw.seen = true; log.info('power: the car sends ' + JSON.stringify(x).slice(0, 300)); }
                const n = needleOf(x);
                if (!n) return;
                pw.drive = n.drive; pw.recup = n.recup; pw.at = Date.now();
                pw.maxD = Math.max(pw.maxD, n.drive);
            }) }, log).then(guard('power watch', (s) => { if (s.error) log.warn('power: ' + s.error); }), (e) => log.warn('power: ' + e));
            let powerShown = null, kwShown = null;
            setInterval(guard('power tick', () => {
                const now = Date.now(), p = powerOf(lookFor(looks.set(key()), mode));     // the look on now (its mode's): its POWER
                // the car's kW now: the engine's (torque x revs) and the e-motor's (the needle's share of its most)
                const fresh = (at) => now - at <= cfg.powerStaleMs;
                const eKw = fresh(pw.at) ? pw.drive / 100 * cfg.emotorKw : 0;
                const gKw = fresh(pw.nmAt) && fresh(pw.rpmAt) && pw.nm !== null && pw.rpm !== null ? pw.nm * pw.rpm / 9549 : 0;
                // the most to compare with: the whole car's with the engine running, the e-motor's driving on electricity
                pw.engine = fresh(pw.rpmAt) && pw.rpm !== null && pw.rpm > 300;
                pw.ref = pw.engine ? cfg.maxKw : cfg.emotorKw;
                pw.kw = Math.min(pw.ref, eKw + gKw); pw.maxKw = Math.max(pw.maxKw, pw.kw);
                const share = pw.kw / pw.ref;
                const target = Math.max(0, Math.min(1, (share - cfg.powerFrom) / (cfg.powerFull - cfg.powerFrom)));
                const tau = target > pw.f ? cfg.powerUpMs : cfg.powerDownMs;
                pw.f += (target - pw.f) * (1 - Math.exp(-cfg.powerTickMs / tau));
                if (pw.f < 0.02 && target === 0) pw.f = 0;           // the last 2 % unseen: off, the lights still again
                // only over a look of ours (not the car's own colour: switched off, another app, the car left)
                const ours = get('active') !== false && !othersOn && !away.away();
                const f = p && p.on && ours ? Math.round(pw.f * 100) / 100 : 0;
                if (f !== powerShown) { powerShown = f; lights.tint(f ? p.color.rgb : null, f ? p.color.bright : 0, f); }
                // the POWER page open: its kW and light shown live
                const live = Math.round(pw.kw) + '/' + pw.ref + '/' + Math.round(pw.f * 100);
                if (live !== kwShown && ui.isVisible('MAIN') && ui0.view === 'power') { kwShown = live; changed(); }
                // for checking the range: the most kW in the last 10 s
                if (now - pw.logAt >= cfg.powerLogMs) {
                    if (pw.maxKw || pw.maxD) log.info('power: max ' + Math.round(pw.maxKw) + ' kW of ' + pw.ref + (pw.engine ? ' (engine on' : ' (electric') + ', eDRIVE needle max ' + pw.maxD + ' %, engine ' + (pw.nm === null ? '-' : Math.round(pw.nm) + ' Nm') + ' at ' + (pw.rpm === null ? '-' : Math.round(pw.rpm)) + ' rpm), light ' + Math.round(pw.f * 100) + ' %');
                    pw.maxKw = 0; pw.maxD = 0; pw.logAt = now;
                }
            }), cfg.powerTickMs);

            /* ---------- another ambient app ---------- */
            setInterval(guard('others', () => {
                const on = othersWrite();
                if (on === othersOn) return;
                othersOn = on;
                log.warn(on ? 'IterioDev\'s Comfort tool writes the ambient lights: standing aside' : 'IterioDev\'s Comfort tool no longer writes the ambient lights');
                applied = null; apply(false); changed();
            }), cfg.othersCheckMs);
            othersOn = othersWrite();

            /* ---------- editing ---------- */
            /** The look being edited in a set (a mode without one gets a copy of the everyday look first). */
            const edited = (s) => {
                if (ui0.edit === 'base') return s.base;
                if (!s.modes[ui0.edit]) s.modes[ui0.edit] = copy(s.base);
                return s.modes[ui0.edit];
            };
            const edit = (name, fn) => guard(name, (v) => {
                used();
                looks.update(key(), (s) => fn(edited(s), v));
                apply(false); changed();
            });
            /*
             * What is edited (ui0.zone, ui0.part): the whole cabin, a zone or one light ('light:<bus.nad>'), all of it or
             * only its lines ('upper') or its lit trim ('lower'). Its slot in the look: the look itself (its colour and
             * effect), zones[slot] or lights[id]. Every slot is a paint: a colour and an effect (Stały, Oddech,
             * Przenikanie with its colours, a speed), or 'car' (the car's own colour).
             */
            const lightOf = (id) => (lights.lights.length ? lights.lights : sample()).filter((l) => lightId(l) === id)[0] || null;
            const slotOf = () => {
                if (ui0.zone.indexOf('light:') === 0) return { in: 'lights', k: ui0.zone.slice(6) };
                if (ui0.zone === 'all') return ui0.part === 'all' ? { in: 'look' } : { in: 'zones', k: 'all:' + ui0.part };
                return { in: 'zones', k: ui0.part === 'all' ? ui0.zone : ui0.zone + ':' + ui0.part };
            };
            const ownOf = (lk) => { const s = slotOf(); return s.in === 'look' ? cabinPaint(lk) : lk[s.in][s.k] || null; };
            /** What the slot shows now: its own paint, else what it gets from the rest of the look. */
            const picking = (lk) => {
                const s = slotOf();
                if (s.in === 'look') return cabinPaint(lk);
                if (lk[s.in][s.k]) return slotPaint(lk, lk[s.in][s.k]);
                if (s.in === 'lights') { const l = lightOf(s.k); return l ? colourOf(lk, l, Z.zoneOf, S.partOf(l)) : cabinPaint(lk); }
                const z = ui0.zone, p = ui0.part;
                const v = (z !== 'all' && p !== 'all' && lk.zones[z]) || (p !== 'all' && lk.zones['all:' + p]);
                return v ? slotPaint(lk, v) : cabinPaint(lk);
            };
            const toSlot = (p) => (p === 'car' ? 'car' : { rgb: p.rgb, bright: p.bright, anim: p.anim || 'solid', colors: p.anim === 'cycle' ? p.colors || [] : undefined, speed: p.speed || 2 });
            /**
             * What follows a change made to the whole cabin or to a zone (all of it, or its LINES or GLOW): everything inside
             * it with a paint of its own (zones, parts, single lights), so WHOLE CABIN really changes the whole cabin and ALL,
             * LINES and GLOW stay in step (their own colour kept where the change is not a colour: an effect, a speed).
             */
            const under = (lk, s) => {
                if (s.in === 'lights') return [];
                const z = ui0.zone, p = ui0.part, out = [];
                // the whole cabin: every zone and its parts (only the part edited, for LINES or GLOW)
                Object.keys(lk.zones).forEach((k) => {
                    if (!lk.zones[k] || (s.in === 'zones' && k === s.k)) return;
                    const kz = k.split(':')[0], kp = k.split(':')[1] || 'all';
                    const inZone = z === 'all' ? kz !== 'all' || p === 'all' : kz === z;
                    if (inZone && (p === 'all' ? true : kp === p)) out.push({ in: 'zones', k });
                });
                // and the single lights in it (of the part edited)
                Object.keys(lk.lights).forEach((id) => {
                    const l = lightOf(id);
                    if (!l || !lk.lights[id] || (z !== 'all' && Z.zoneOf(l) !== z) || (p !== 'all' && S.partOf(l) !== p)) return;
                    out.push({ in: 'lights', k: id });
                });
                return out;
            };
            /** Change the slot's paint: fn(paint copy | 'car') -> the new paint | 'car' (a slot without one gets one). */
            const paint = (lk, fn) => {
                const cur = picking(lk), p = fn(cur === 'car' ? 'car' : copy(cur));
                if (p === undefined) return;
                const s = slotOf();
                under(lk, s).forEach((c) => {
                    const v = lk[c.in][c.k], q = fn(v === 'car' ? 'car' : copy(slotPaint(lk, v)));
                    if (q !== undefined) lk[c.in][c.k] = toSlot(q);
                });
                if (s.in === 'look') {
                    if (p === 'car') { lk.color = null; lk.anim = 'solid'; lk.colors = []; return; }
                    lk.color = { rgb: p.rgb, bright: p.bright }; lk.anim = p.anim || 'solid'; lk.colors = p.colors || []; lk.speed = p.speed || 2;
                    return;
                }
                lk[s.in][s.k] = toSlot(p);
            };
            const fresh = () => ({ rgb: [0, 70, 255], bright: cfg.startBright, anim: 'solid', speed: 2 });
            const sameRgb = (a, b) => a.rgb.every((x, i) => Math.abs(x - b[i]) < 4);
            const acts = {
                view: (v) => { ui0.view = v; changed(); },
                edit: (k) => { ui0.edit = k; if (k !== 'base') { ui0.zone = 'all'; ui0.list = 'all'; ui0.part = 'all'; ui0.page = 0; } changed(); },
                editMode: (k) => { ui0.edit = k; ui0.zone = 'all'; ui0.list = 'all'; ui0.part = 'all'; ui0.page = 0; ui0.tab = 0; ui0.view = 'look'; changed(); },
                // the zone edited and listed; a light picked keeps the zone listed, a second tap on it goes back to it
                zone: (z) => { if (ui0.list !== z) ui0.page = 0; ui0.zone = z; ui0.list = z; changed(); },
                page: (d) => { ui0.page = Math.max(0, ui0.page + d); changed(); },
                light: (id) => { ui0.zone = ui0.zone === 'light:' + id ? ui0.list : 'light:' + id; changed(); },
                part: (p) => { ui0.part = p; changed(); },
                // a colour: the slot's colour; in Przenikanie a tap adds it to the end of the slot's colours (the same one
                // again too: it then shows longer), dropColor(i) takes one out
                color: edit('color', (lk, rgb) => { const own = !!ownOf(lk); paint(lk, (p) => {
                    const q = p === 'car' ? fresh() : p;
                    if (q.anim === 'cycle') {
                        // a slot cycling only by the rest of the look starts a cycle of its own: its first colour this one
                        const cs = own && q.colors ? q.colors : [];
                        if (cs.length < MAX_COLORS) cs.push({ rgb, bright: q.bright });
                        q.colors = cs;
                        if (cs.length) q.rgb = cs[0].rgb;
                        return q;
                    }
                    q.rgb = rgb;
                    return q;
                }); }),
                carColor: edit('car colour', (lk) => paint(lk, () => 'car')),
                // the slot's own paint taken away: it gets the rest of the look's again
                zoneReset: edit('zone reset', (lk) => { const sl = slotOf(); if (sl.in !== 'look') delete lk[sl.in][sl.k]; }),
                bright: edit('brightness', (lk, v) => paint(lk, (p) => {
                    if (p === 'car') return undefined;
                    p.bright = Math.max(10, Math.min(100, Math.round(v)));
                    if (p.colors) p.colors.forEach((c) => { c.bright = p.bright; });
                    return p;
                })),
                brighter: edit('brighter', (lk) => paint(lk, (p) => (p === 'car' ? undefined : Object.assign(p, { bright: Math.min(100, p.bright + 10) })))),
                dimmer: edit('dimmer', (lk) => paint(lk, (p) => (p === 'car' ? undefined : Object.assign(p, { bright: Math.max(10, p.bright - 10) })))),
                anim: edit('animation', (lk, anim) => { const own = !!ownOf(lk) && (slotOf().in !== 'look' || lk.anim === 'cycle'); paint(lk, (p) => {
                    const q = p === 'car' ? fresh() : p;
                    q.anim = anim;
                    // Przenikanie starts empty: the colours tapped next are the cycle (until then the slot stays as it is)
                    if (anim === 'cycle' && !(own && q.colors && q.colors.length)) q.colors = [];
                    return q;
                }); }),
                speed: edit('speed', (lk, speed) => paint(lk, (p) => (p === 'car' ? undefined : Object.assign(p, { speed })))),
                dropColor: edit('drop colour', (lk, i) => paint(lk, (p) => {
                    if (p === 'car' || !p.colors || !p.colors[i]) return undefined;
                    p.colors.splice(i, 1);
                    if (p.colors.length) p.rgb = p.colors[0].rgb;
                    return p;
                })),
                clearColors: edit('clear colours', (lk) => paint(lk, (p) => (p === 'car' ? undefined : Object.assign(p, { colors: [] })))),
                // the presets: the look edited saved whole (every zone's and light's colour, the animation), put back on
                // the look edited, taken away
                presetSave: guard('preset save', () => {
                    used();
                    looks.update(key(), (s) => {
                        if (s.presets.length >= MAX_PRESETS) return;
                        let n = 1;
                        while (s.presets.some((p) => p.name === 'Zestaw ' + n)) n++;
                        s.presets.push({ name: 'Zestaw ' + n, look: copy(s.modes[ui0.edit] || s.base) });
                    });
                    changed();
                }),
                presetUse: guard('preset use', (i) => {
                    used();
                    looks.update(key(), (s) => {
                        const p = s.presets[i];
                        if (!p) return;
                        if (ui0.edit === 'base') s.base = copy(p.look); else s.modes[ui0.edit] = copy(p.look);
                    });
                    ui0.zone = 'all'; ui0.list = 'all'; ui0.part = 'all'; ui0.page = 0;
                    apply(true); changed();
                }),
                presetDrop: guard('preset drop', (i) => { looks.update(key(), (s) => { s.presets.splice(i, 1); }); changed(); }),
                ownLook: edit('own look', () => { /* edited() made the copy */ }),
                dropLook: guard('drop look', () => {
                    if (ui0.edit === 'base') return;
                    const m = ui0.edit;
                    looks.update(key(), (s) => { s.modes[m] = null; });
                    apply(false); changed();
                }),
                // one look always, or a look by driving mode (v: true / false; none: the other one)
                modesOn: guard('modes on', (v) => { used(); looks.update(key(), (s) => { s.modesOn = typeof v === 'boolean' ? v : !s.modesOn; }); if (!looks.set(key()).modesOn) ui0.edit = 'base'; apply(true); changed(); }),
                // POWER: on / off, its colour, its brightness (the driver's set: shared or the profile's)
                // POWER of the look edited (EVERYDAY or a drive mode's): on / off, its colour, its brightness
                powerOn: edit('power on', (lk, v) => { const p = powerOf(lk); lk.power = { on: typeof v === 'boolean' ? v : !p.on, color: p.color }; }),
                powerColor: edit('power colour', (lk, rgb) => { const p = powerOf(lk); lk.power = { on: true, color: { rgb, bright: p.color.bright } }; }),
                powerBright: edit('power brightness', (lk, v) => { const p = powerOf(lk); lk.power = { on: p.on, color: { rgb: p.color.rgb, bright: Math.max(10, Math.min(100, Math.round(v))) } }; }),
                perProfile: guard('per profile', () => { settings.set('perProfile', get('perProfile') !== true); }),
                reset: guard('reset', () => { looks.resetProfile(key()); applied = null; apply(true); changed(); }),
            };

            /* ---------- the screen ---------- */
            function model() {
                const k = key(), set = looks.set(k), list = modesList();
                if (ui0.edit !== 'base' && (list.indexOf(ui0.edit) < 0 || !set.modesOn)) ui0.edit = 'base';
                const look = ui0.edit === 'base' ? set.base : set.modes[ui0.edit] || set.base;
                const shownLights = lights.lights.length ? lights.lights : sample();
                const pick = picking(look);
                let notice = null;
                if (othersOn) notice = { text: 'Ambient Light (IterioDev) też steruje światłami: wyłącz w nim ambient albo go odinstaluj', color: 'bad' };
                else if (get('active') === false) notice = { text: 'Sterowanie światłem wyłączone w Ustawieniach: świeci kolor auta' };
                else if (away.away()) notice = { text: 'Auto zamknięte / uśpione: świeci kolor auta' };
                else if (lights.state === 'none') notice = { text: 'Moduły świateł nie odpowiadają (auto uśpione?): spróbuję ponownie' };
                const names = looks.names().map((n) => { const s = looks.set(n.key); return { key: n.key, name: n.name, color: s.base.color, look: s.base }; });
                return {
                    act: acts, set, look, edit: ui0.edit, inherits: ui0.edit !== 'base' && !set.modes[ui0.edit], view: ui0.view,
                    zone: ui0.zone, part: ui0.part, list: ui0.list, page: ui0.page, paint: pick, own: ui0.zone !== 'all' || ui0.part !== 'all' ? !!ownOf(look) : true,
                    now: lookFor(set, mode), mode, modes: list,
                    lights: shownLights, lightsFrom: lights.lights.length ? 'car' : 'sample',
                    profile: prof.current(), perProfile: get('perProfile') === true, key: k, names, notice, t: Date.now(),
                    badge: mode ? { text: D.NAMES[mode].toUpperCase(), color: '#4d9fff' } : null,
                    power: powerOf(look), powerNow: pw.f, kw: Math.round(pw.kw), maxKw: pw.ref || cfg.emotorKw, electric: !pw.engine, powerFrom: cfg.powerFrom, powerFull: cfg.powerFull,
                };
            }
            let drawQueued = false, lastDraw = 0;
            const draw = guard('draw', () => {
                drawQueued = false;
                if (!ui.isVisible('MAIN')) return undefined;
                lastDraw = Date.now();
                const cv = ctx.canvas(1600, 520).clear('#05070a');
                P.draw(ui0.tab, cv, ctx.theme(), model());
                return ui.image('MAIN_GFX', cv);
            });
            function changed() { if (!drawQueued) { drawQueued = true; setTimeout(draw, 0); } }
            // a moving look (Przenikanie, Oddech) moves on the cabin picture too
            setInterval(guard('redraw', () => {
                if (!ui.isVisible('MAIN')) return;
                const set = looks.set(key()), lk = ui0.edit === 'base' ? set.base : set.modes[ui0.edit] || set.base;
                const sc = sceneOf(lk, Z.zoneOf, S.partOf).scene;
                if (sc && S.moves(sc) && Date.now() - lastDraw >= cfg.previewMs) changed();
            }), 100);
            ui.onVisible(guard('visible', (name, on) => { if (name === 'MAIN' && on) { used(); changed(); } }));
            if (ctx.onTab) ctx.onTab(guard('tab', (i) => { ui0.tab = Math.max(0, Math.min(P.TABS.length - 1, i | 0)); changed(); }));
            if (ctx.onLayout) ctx.onLayout(guard('layout', changed));
            if (ui.onFocus) ui.onFocus(guard('focus', (name, on) => { if (name === 'MAIN' && on) changed(); }));
            settings.onChange(guard('settings', (k) => {
                log.info('setting ' + k + ' = ' + get(k));
                if (k === 'perProfile') { const p = prof.current(); if (p && p.name && key() !== 'shared') looks.name(key(), p.name); }
                apply(true); changed();
            }));

            /* ---------- the log ---------- */
            setInterval(guard('status', () => {
                const p = prof.current();
                log.info('status: mode ' + (mode || '-') + ', profile ' + (p ? p.id + (p.guest ? ' (guest)' : '') : '-') + ', colours ' + key() +
                    ', lights ' + lights.lights.length + ' ' + lights.state + ', writes ' + lights.writes + ', blocked ' + link.blocked + (othersOn ? ', IterioDev writes' : ''));
            }), cfg.statusLogMs);
            process.on('exit', () => { try { lights.stop(); } catch (e) { /* exiting */ } });

            apply(false);
            changed();
            log.info('started: Ambient ' + ((ctx.spec && ctx.spec.version) || '?') + ', ' + (get('perProfile') === true ? 'per profile' : 'shared colours') +
                (get('active') === false ? ', switched off' : ''));
        } catch (e) {
            log.error('start: ' + (e && e.stack || e));
        }
    },
});
