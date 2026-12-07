'use strict';
/**
 * looks.js - what the ambient light should show: a "look" for everyday driving and one for each driving mode, kept
 * once for everybody or once per BMW driver profile. Node 8, never throws out of a public call.
 *
 * A look:    { color: { rgb: [r, g, b], bright: 0-100 } | null (null: the car's own colour),
 *              zones: { <zone id>: { rgb, bright } | 'car' } (a zone with its own colour, or given to the car),
 *              anim: 'solid' | 'breathing' | 'cycle',
 *              colors: [{ rgb, bright } x 0..5] (cycle: the colours the whole cabin flows through, in order),
 *              speed: 1 slow | 2 normal | 3 fast (breathing, cycle) }
 * A set:     { base: look, modesOn: bool, modes: { <mode>: look | null (null: the base look in that mode) } }
 * The file:  { v: 1, shared: set, profiles: { <BMW profile id>: { name, set } } }   (looks.json in the data folder,
 *            written atomically: tmp + rename, a broken file put aside as looks.json.bad)
 *
 * With "Osobne ustawienia dla profili" off every driver uses `shared`. On, each BMW profile gets its own set, made
 * from a copy of `shared` the first time that profile is seen; BMW's Guest profile (and no profile at all) uses
 * `shared`, so a guest never changes someone's colours.
 *
 *   const L = createLooks({ file, log })
 *   L.keyFor(perProfile, profileId, guest) -> 'shared' | profileId
 *   L.set(key) -> the set (a copy)            L.update(key, fn(set)) -> saves; fn changes the set in place
 *   L.name(key, name)  L.names() -> [{ key, name }]       L.resetProfile(key)
 *   lookFor(set, mode) -> the look to show     sceneOf(look, zoneOf) -> { scene | null, carZones: [zone] }
 */
const fs = require('fs');
const { ZONES } = require('./zones');
const { MODES } = require('./drive');

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const isNum = (x) => typeof x === 'number' && isFinite(x);
const ANIMS = ['solid', 'breathing', 'cycle'];
const ANIM_NAMES = { solid: 'Stały', breathing: 'Oddech', cycle: 'Przenikanie' };
const SPEED_NAMES = { 1: 'Wolno', 2: 'Średnio', 3: 'Szybko' };
const MAX_COLORS = 5;
const ID = /^[A-Za-z0-9][A-Za-z0-9._:@+={}-]{0,127}$/;

function cleanColor(c) {
    if (!c || typeof c !== 'object' || !Array.isArray(c.rgb) || c.rgb.length !== 3 || !c.rgb.every(isNum)) return null;
    return { rgb: c.rgb.map((x) => clamp(Math.round(x), 0, 255)), bright: clamp(Math.round(isNum(c.bright) ? c.bright : 100), 0, 100) };
}
function cleanLook(l) {
    const out = { color: null, zones: {}, anim: 'solid', colors: [], speed: 2 };
    if (!l || typeof l !== 'object') return out;
    out.color = cleanColor(l.color);
    if (l.zones && typeof l.zones === 'object') {
        ZONES.forEach((z) => {
            const v = l.zones[z];
            if (v === 'car') out.zones[z] = 'car';
            else if (cleanColor(v)) out.zones[z] = cleanColor(v);
        });
    }
    if (ANIMS.indexOf(l.anim) >= 0) out.anim = l.anim;
    if (Array.isArray(l.colors)) out.colors = l.colors.map(cleanColor).filter(Boolean).slice(0, MAX_COLORS);
    if (l.speed === 1 || l.speed === 3) out.speed = l.speed;
    return out;
}
function cleanSet(s) {
    const out = defaultSet();
    if (!s || typeof s !== 'object') return out;
    out.base = cleanLook(s.base);
    out.modesOn = s.modesOn !== false;
    MODES.forEach((m) => { out.modes[m] = s.modes && s.modes[m] ? cleanLook(s.modes[m]) : null; });
    return out;
}

/** The starting set: BMW blue everyday, red in Sport+ and Sport, blue-white Electric; the other modes as everyday. */
function defaultSet() {
    const look = (rgb) => ({ color: { rgb, bright: 80 }, zones: {}, anim: 'solid', colors: [], speed: 2 });
    const modes = {};
    MODES.forEach((m) => { modes[m] = null; });
    modes.sportplus = look([255, 0, 0]);
    modes.sport = look([255, 60, 0]);
    modes.electric = look([0, 170, 255]);
    return { base: look([0, 70, 255]), modesOn: true, modes };
}

const copy = (x) => JSON.parse(JSON.stringify(x));

function lookFor(set, mode) {
    if (!set) return cleanLook(null);
    if (set.modesOn && mode && set.modes && set.modes[mode]) return set.modes[mode];
    return set.base;
}

/**
 * The scene lights.js shows for a look (scenes.js with a pick(light) per zone), and the zones given to the car.
 * scene null: nothing of ours (every light the car's own colour).
 */
function sceneOf(look, zoneOf) {
    const l = cleanLook(look), carZones = [];
    // cycle: the whole cabin flows through the driver's colours (the zones' own colours wait for a still look);
    // fewer than two colours is no cycle, the look's colour stays
    if (l.anim === 'cycle' && l.colors.length >= 2) {
        return { scene: { kind: 'cycle', colors: l.colors, upper: l.colors[0], lower: l.colors[0], speed: l.speed }, carZones: [] };
    }
    ZONES.forEach((z) => { if (l.zones[z] === 'car' || (!l.color && !l.zones[z])) carZones.push(z); });
    if (carZones.length === ZONES.length) return { scene: null, carZones };
    const fill = l.color || { rgb: [0, 0, 0], bright: 0 };
    const pick = (light) => { const v = l.zones[zoneOf(light)]; return v && v !== 'car' ? v : null; };
    return { scene: { kind: l.anim === 'breathing' ? 'breathing' : 'solid', upper: fill, lower: fill, speed: l.speed, pick }, carZones };
}

function createLooks(o) {
    const file = o.file, log = o.log || { info() {}, warn() {} };
    let data = { v: 1, shared: defaultSet(), profiles: {} };
    if (file) {
        try {
            if (fs.existsSync(file)) {
                const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
                data.shared = cleanSet(raw.shared);
                Object.keys(raw.profiles || {}).forEach((k) => {
                    if (!ID.test(k)) return;
                    const p = raw.profiles[k] || {};
                    data.profiles[k] = { name: typeof p.name === 'string' ? p.name.slice(0, 40) : null, set: cleanSet(p.set) };
                });
            }
        } catch (e) {
            log.warn('looks: ' + file + ' not read (' + e.message + '), starting fresh');
            try { fs.renameSync(file, file + '.bad'); } catch (e2) { /* nothing to keep */ }
        }
    }
    function save() {
        if (!file) return;
        try {
            const tmp = file + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(data));
            fs.renameSync(tmp, file);
        } catch (e) { log.warn('looks: not saved: ' + e.message); }
    }
    function entry(key) {
        if (key === 'shared' || !ID.test(String(key))) return null;
        if (!data.profiles[key]) {
            data.profiles[key] = { name: null, set: copy(data.shared) };
            log.info('looks: profile ' + key + ' gets its own colours (a copy of the shared ones)');
            save();
        }
        return data.profiles[key];
    }
    return {
        keyFor(perProfile, profileId, guest) { return perProfile && profileId && !guest && ID.test(profileId) ? profileId : 'shared'; },
        set(key) { const e = entry(key); return copy(e ? e.set : data.shared); },
        update(key, fn) {
            const e = entry(key), s = e ? e.set : data.shared;
            try { fn(s); } catch (err) { log.warn('looks: ' + err.message); }
            const clean = cleanSet(s);
            if (e) e.set = clean; else data.shared = clean;
            save();
        },
        name(key, name) {
            const e = data.profiles[key];
            if (!e || typeof name !== 'string' || !name.trim() || e.name === name.trim()) return;
            e.name = name.trim().slice(0, 40); save();
        },
        names() { return Object.keys(data.profiles).map((k) => ({ key: k, name: data.profiles[k].name })); },
        resetProfile(key) {
            if (key === 'shared') { data.shared = defaultSet(); save(); return; }
            if (data.profiles[key]) { data.profiles[key].set = copy(data.shared); save(); }
        },
    };
}

/**
 * The change from what the lights show now to a new scene: a blend (scenes.js) that ends in it, or the scene itself
 * when there is nothing to blend from; null for the car's own colour. at(light) -> { rgb, bright } | null: what the light shows now.
 */
function blendTo(next, at) {
    if (!at) return next;
    const from = (light) => at(light) || { rgb: [0, 0, 0], bright: 0 };
    if (!next) return null;                     // to the car's own colour: given back at once (no blend through dark)
    return { kind: 'blend', upper: next.upper, lower: next.upper, pick: next.pick, from, then: next, speed: 2 };
}

module.exports = { createLooks, lookFor, sceneOf, blendTo, defaultSet, cleanLook, cleanSet, ANIMS, ANIM_NAMES, SPEED_NAMES, MAX_COLORS };
