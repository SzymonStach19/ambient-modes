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
const { createLooks, lookFor, sceneOf, blendTo, MAX_COLORS } = require('./looks');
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
            const ui0 = { tab: 0, edit: 'base', zone: 'all' };
            const get = (k) => settings.get(k);
            const key = () => { const p = prof.current(); return looks.keyFor(get('perProfile') === true, p && p.id, p && p.guest); };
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
                lights.find().then(guard('found done', () => {
                    known.readFails = lights.readFail ? (known.readFails || 0) + 1 : lights.lights.length && !lights.blind ? 0 : known.readFails || 0;
                    saveKnown();
                    log.info('lights: ' + lights.lights.length + ' (' + lights.state + ')' + (lights.blind ? ', one colour per bus' : ''));
                }), (e) => log.warn('lights: ' + e));
            });
            setTimeout(find, cfg.findAfterMs);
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
                const sc = sceneOf(look, Z.zoneOf);
                const carZones = sc.carZones;
                lights.carOwn('zones', carZones.length ? (l) => carZones.indexOf(Z.zoneOf(l)) >= 0 : null);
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

            /* ---------- the driving mode ---------- */
            const seenRaw = [];
            ctx.signals.watch(FES, '1', { statusFESVehicleDynamicSwitchHMI: guard('driving mode', (v) => {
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
                const k = key();
                if (k !== 'shared') { looks.set(k); if (p.name) looks.name(k, p.name); }
                apply(true); changed();
            }
            const onProfile = guard('profile', (v) => {
                if (prof.seen(v)) { readName(prof.current().id); profileChanged('signed in'); }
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
            /** The colour of what is edited: the zone's own, else the look's; 'car' for the car's own. */
            const picking = (lk) => {
                if (ui0.zone !== 'all') { const z = lk.zones[ui0.zone]; if (z) return z; }
                return lk.color || 'car';
            };
            const setPicked = (lk, c) => { if (ui0.zone === 'all') lk.color = c; else lk.zones[ui0.zone] = c; };
            const recolor = (lk, f) => {
                const c = picking(lk);
                if (c === 'car') return;
                setPicked(lk, f({ rgb: c.rgb.slice(), bright: c.bright }));
            };
            const hueOfLook = (lk) => { const c = picking(lk); return c === 'car' ? 0 : S.hueOf(c.rgb); };
            const sameRgb = (a, b) => a.rgb.every((x, i) => Math.abs(x - b[i]) < 4);
            const acts = {
                edit: (k) => { ui0.edit = k; if (k !== 'base') ui0.zone = 'all'; changed(); },
                editMode: (k) => { ui0.edit = k; ui0.zone = 'all'; ui0.tab = 0; changed(); },
                zone: (z) => { ui0.zone = z; changed(); },
                color: edit('color', (lk, rgb) => {
                    const c = picking(lk), bright = c !== 'car' ? c.bright : cfg.startBright;
                    if (lk.anim === 'cycle') {
                        const at = lk.colors.findIndex((x) => sameRgb(x, rgb));
                        if (at >= 0) lk.colors.splice(at, 1);
                        else if (lk.colors.length < MAX_COLORS) lk.colors.push({ rgb, bright });
                        return;
                    }
                    setPicked(lk, { rgb, bright });
                }),
                carColor: edit('car colour', (lk) => { if (ui0.zone === 'all') lk.color = null; else lk.zones[ui0.zone] = 'car'; }),
                zoneReset: edit('zone reset', (lk) => { delete lk.zones[ui0.zone]; }),
                hueUp: edit('hue up', (lk) => recolor(lk, (c) => ({ rgb: S.hsv(S.stepHue(hueOfLook(lk), 15), 1, 1), bright: c.bright }))),
                hueDown: edit('hue down', (lk) => recolor(lk, (c) => ({ rgb: S.hsv(S.stepHue(hueOfLook(lk), -15), 1, 1), bright: c.bright }))),
                brighter: edit('brighter', (lk) => recolor(lk, (c) => ({ rgb: c.rgb, bright: Math.min(100, c.bright + 10) }))),
                dimmer: edit('dimmer', (lk) => recolor(lk, (c) => ({ rgb: c.rgb, bright: Math.max(10, c.bright - 10) }))),
                anim: edit('animation', (lk, anim) => {
                    lk.anim = anim;
                    // Przenikanie starts from the look's own colour
                    if (lk.anim === 'cycle' && !lk.colors.length && lk.color) lk.colors.push(copy(lk.color));
                }),
                speed: edit('speed', (lk, speed) => { lk.speed = speed; }),
                clearColors: edit('clear colours', (lk) => { lk.colors = []; }),
                ownLook: edit('own look', () => { /* edited() made the copy */ }),
                dropLook: guard('drop look', () => {
                    if (ui0.edit === 'base') return;
                    const m = ui0.edit;
                    looks.update(key(), (s) => { s.modes[m] = null; });
                    apply(false); changed();
                }),
                modesOn: guard('modes on', () => { looks.update(key(), (s) => { s.modesOn = !s.modesOn; }); apply(true); changed(); }),
                perProfile: guard('per profile', () => { settings.set('perProfile', get('perProfile') !== true); }),
                reset: guard('reset', () => { looks.resetProfile(key()); applied = null; apply(true); changed(); }),
            };

            /* ---------- the screen ---------- */
            function model() {
                const k = key(), set = looks.set(k), list = modesList();
                if (ui0.edit !== 'base' && list.indexOf(ui0.edit) < 0) ui0.edit = 'base';
                const look = ui0.edit === 'base' ? set.base : set.modes[ui0.edit] || set.base;
                const shownLights = lights.lights.length ? lights.lights : sample();
                const pick = picking(look);
                let notice = null;
                if (othersOn) notice = { text: 'Ambient Light (IterioDev) też steruje światłami: wyłącz w nim ambient albo go odinstaluj', color: 'bad' };
                else if (get('active') === false) notice = { text: 'Sterowanie światłem wyłączone w Ustawieniach: świeci kolor auta' };
                else if (away.away()) notice = { text: 'Auto zamknięte / uśpione: świeci kolor auta' };
                else if (lights.state === 'none') notice = { text: 'Moduły świateł nie odpowiadają (auto uśpione?): spróbuję ponownie' };
                const names = looks.names().map((n) => { const s = looks.set(n.key); return { key: n.key, name: n.name, color: s.base.color }; });
                return {
                    act: acts, set, look, edit: ui0.edit, zone: ui0.edit === 'base' || set.modes[ui0.edit] ? ui0.zone : 'all',
                    // the cabin picture: the look edited on Wygląd, what the car shows now on the other tabs
                    cabinLook: ui0.tab === 0 ? look : lookFor(set, mode), cabinZone: ui0.tab === 0 ? ui0.zone : 'all', cabinPick: ui0.tab === 0 && (ui0.edit === 'base' || !!set.modes[ui0.edit]),
                    picking: pick, hue: pick === 'car' ? 0 : S.hueOf(pick.rgb), mode, modes: list,
                    lights: shownLights, lightsFrom: lights.lights.length ? 'car' : 'sample',
                    profile: prof.current(), perProfile: get('perProfile') === true, key: k, names, notice, t: Date.now(),
                    badge: mode ? { text: D.NAMES[mode].toUpperCase(), color: '#4d9fff' } : null,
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
                if (lk.anim === 'cycle' && Date.now() - lastDraw >= cfg.previewMs) changed();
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
