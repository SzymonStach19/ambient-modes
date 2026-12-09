'use strict';
/**
 * looks.js - what the ambient light should show: a "look" for everyday driving and one for each driving mode, kept
 * once for everybody or once per BMW driver profile. Node 8, never throws out of a public call.
 *
 * A look:    { color: { rgb: [r, g, b], bright: 0-100 } | null (null: the car's own colour),
 *              zones: { <slot>: paint | 'car' }: a zone's own paint (cleanPaint: a colour, maybe its own effect), or
 *                     the zone given to the car. A slot is a
 *                     zone ('dash'), a part of a zone ('dash:upper' its lines and decor, 'dash:lower' its lit trim:
 *                     footwells, handles, pockets, trays) or a part of the whole cabin ('all:upper', 'all:lower'),
 *              lights: { <light id 'bus.nad'>: paint | 'car' } (one light on its own),
 *              anim: 'solid' | 'breathing' | 'cycle',
 *              colors: [{ rgb, bright } x 0..8] (cycle: the colours the cabin flows through, in order),
 *              speed: 1 slow | 2 normal | 3 fast (breathing, cycle) }
 * A light's colour: its own, else its zone part's, its zone's, the cabin part's, the look's colour (colourOf).
 * A set:     { base: look, modesOn: bool, modes: { <mode>: look | null (null: the base look in that mode) },
 *              presets: [{ name, look } x 0..8] (saved looks, every zone's and light's colour kept) }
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
const MAX_COLORS = 8, MAX_PRESETS = 8, MAX_LIGHTS = 80;
const PARTS = ['upper', 'lower'];
const PART_NAMES = { all: 'Wszystko', upper: 'Linie', lower: 'Podświetlenie' };
const SLOTS = ZONES.concat(...ZONES.map((z) => PARTS.map((p) => z + ':' + p)), PARTS.map((p) => 'all:' + p));
const LIGHT_ID = /^\d{1,2}\.\d{1,3}$/;
/** A light's id in a look: its bus and its place on the bus (the same for a car from one search to the next). */
const lightId = (l) => (l && typeof l.bus === 'number' && typeof l.nad === 'number' ? l.bus + '.' + l.nad : null);
const ID = /^[A-Za-z0-9][A-Za-z0-9._:@+={}-]{0,127}$/;

function cleanColor(c) {
    if (!c || typeof c !== 'object' || !Array.isArray(c.rgb) || c.rgb.length !== 3 || !c.rgb.every(isNum)) return null;
    return { rgb: c.rgb.map((x) => clamp(Math.round(x), 0, 255)), bright: clamp(Math.round(isNum(c.bright) ? c.bright : 100), 0, 100) };
}
/**
 * A slot's paint: a colour, and optionally its own effect: { rgb, bright, anim?, colors?, speed? }. Without anim it
 * goes with the look's effect when that is Oddech, else it is still (a slot's own colour over a cabin that cycles).
 */
function cleanPaint(v) {
    const c = cleanColor(v);
    if (!c) return null;
    if (ANIMS.indexOf(v.anim) >= 0) c.anim = v.anim;
    if (Array.isArray(v.colors)) { const cs = v.colors.map(cleanColor).filter(Boolean).slice(0, MAX_COLORS); if (cs.length) c.colors = cs; }
    if (v.speed === 1 || v.speed === 2 || v.speed === 3) c.speed = v.speed;
    if (v.breathe === true) c.breathe = true;          // a cycle that also breathes (a still one: anim 'breathing')
    return c;
}
function cleanLook(l) {
    const out = { color: null, zones: {}, lights: {}, anim: 'solid', colors: [], speed: 2 };
    if (!l || typeof l !== 'object') return out;
    out.color = cleanColor(l.color);
    const val = (v) => (v === 'car' ? 'car' : cleanPaint(v));
    if (l.zones && typeof l.zones === 'object') SLOTS.forEach((z) => { if (val(l.zones[z])) out.zones[z] = val(l.zones[z]); });
    if (l.lights && typeof l.lights === 'object') {
        Object.keys(l.lights).filter((k) => LIGHT_ID.test(k)).slice(0, MAX_LIGHTS).forEach((k) => { if (val(l.lights[k])) out.lights[k] = val(l.lights[k]); });
    }
    if (ANIMS.indexOf(l.anim) >= 0) out.anim = l.anim;
    if (Array.isArray(l.colors)) out.colors = l.colors.map(cleanColor).filter(Boolean).slice(0, MAX_COLORS);
    if (l.speed === 1 || l.speed === 3) out.speed = l.speed;
    if (l.breathe === true) out.breathe = true;
    // POWER (this look's): toward this colour as the car pulls, over the look; kept only once set
    if (l.power && typeof l.power === 'object') {
        const c = cleanColor(l.power.color);
        out.power = { on: l.power.on === true, color: c || { rgb: [255, 0, 0], bright: 100 } };
    }
    return out;
}
/** A look's POWER, off when it has none. */
const powerOf = (look) => (look && look.power) || { on: false, color: { rgb: [255, 0, 0], bright: 100 } };
function cleanSet(s) {
    const out = defaultSet();
    if (!s || typeof s !== 'object') return out;
    out.base = cleanLook(s.base);
    out.modesOn = s.modesOn !== false;
    MODES.forEach((m) => { out.modes[m] = s.modes && s.modes[m] ? cleanLook(s.modes[m]) : null; });
    if (Array.isArray(s.presets)) {
        out.presets = s.presets.filter((p) => p && typeof p === 'object').slice(0, MAX_PRESETS)
            .map((p, i) => ({ name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 24) : 'Zestaw ' + (i + 1), look: cleanLook(p.look) }));
    }
    return out;
}

/** The starting set: BMW blue everyday, red in Sport+ and Sport, blue-white Electric; the other modes as everyday. */
function defaultSet() {
    const look = (rgb) => ({ color: { rgb, bright: 80 }, zones: {}, lights: {}, anim: 'solid', colors: [], speed: 2 });
    const modes = {};
    MODES.forEach((m) => { modes[m] = null; });
    modes.sportplus = look([255, 0, 0]);
    modes.sport = look([255, 60, 0]);
    modes.electric = look([0, 170, 255]);
    return { base: look([0, 70, 255]), modesOn: true, modes, presets: [] };
}

const copy = (x) => JSON.parse(JSON.stringify(x));

function lookFor(set, mode) {
    if (!set) return cleanLook(null);
    if (set.modesOn && mode && set.modes && set.modes[mode]) return set.modes[mode];
    return set.base;
}

/** The look's own paint, for every light without one of its own: its colour and its effect; 'car' for none. */
function cabinPaint(look) {
    if (!look) return 'car';
    // (a cycle of fewer than two colours stays a cycle being made: it shows as its colour, scenes: paintScene)
    const cs = look.colors || [], cyc = look.anim === 'cycle';
    const c = look.color || (cyc && cs.length ? cs[0] : null);
    if (!c) return 'car';
    const p = { rgb: c.rgb, bright: c.bright, anim: cyc ? 'cycle' : look.anim === 'breathing' ? 'breathing' : 'solid', colors: cyc ? cs : undefined, speed: look.speed || 2 };
    if (cyc && look.breathe) p.breathe = true;
    return p;
}
/** A slot's value as the paint it shows (its effect filled in from the look's where it has none). */
function slotPaint(look, v) {
    if (!v || v === 'car') return v || null;
    // without its own effect: still, or breathing when the look breathes (still or cycling)
    const anim = v.anim || (look.anim === 'breathing' || (look.anim === 'cycle' && look.breathe) ? 'breathing' : 'solid');
    const p = { rgb: v.rgb, bright: v.bright, anim, colors: anim === 'cycle' ? v.colors : undefined, speed: v.speed || look.speed || 2 };
    if (anim === 'cycle' && v.breathe) p.breathe = true;
    return p;
}
/** The slot a light takes its paint from: its own, its zone part's, its zone's, the cabin part's; null: the look's. */
function slotOfLight(look, light, zoneOf, part) {
    const id = lightId(light), z = zoneOf(light), p = part || (light && light.part === 'upper' ? 'upper' : 'lower');
    const zs = look.zones || {}, ls = look.lights || {};
    return (id && ls[id]) || zs[z + ':' + p] || zs[z] || zs['all:' + p] || null;
}
/** What one light gets from a look: a paint { rgb, bright, anim, colors?, speed } | 'car' (the car's own colour).
 * part: 'upper' | 'lower' (scenes.partOf). */
function colourOf(look, light, zoneOf, part) {
    if (!look) return 'car';
    const v = slotOfLight(look, light, zoneOf, part);
    return v ? slotPaint(look, v) : cabinPaint(look);
}
/** The scene that shows one paint (scenes.js). */
function paintScene(p) {
    const kind = p.anim === 'cycle' && p.colors && p.colors.length >= 2 ? 'cycle' : p.anim === 'breathing' ? 'breathing' : 'solid';
    return { kind, upper: p, lower: p, colors: kind === 'cycle' ? p.colors : undefined, speed: p.speed || 2, breathe: kind === 'cycle' && !!p.breathe };
}
/** A paint's colour to start from (a blend into it, a still picture of it). */
const firstOf = (p) => (p.anim === 'cycle' && p.colors && p.colors.length >= 2 ? p.colors[0] : { rgb: p.rgb, bright: p.bright });

/**
 * The scene lights.js shows for a look, and which lights are the car's. Every light gets the paint of its slot (a
 * single light, a zone part, a zone, the cabin part, else the look's own), so the doors can cycle while the dash
 * stays still. All of it still: one 'solid' scene with pick(light). One paint for every light: that paint's scene (a
 * bus all one colour: one write). Else a 'mix' scene, sub(light) -> that light's scene, all on the same clock.
 * scene null: nothing of ours (every light the car's own colour). car(light) -> true: that light is given to the car.
 */
function sceneOf(look, zoneOf, partOf) {
    const l = cleanLook(look), carZones = [];
    const at = (light) => colourOf(l, light, zoneOf, partOf ? partOf(light) : null);
    const own = (v) => v && v !== 'car';
    const cab = cabinPaint(l);
    const slots = Object.keys(l.zones).map((k) => l.zones[k]).concat(Object.keys(l.lights).map((k) => l.lights[k]));
    if (!own(cab) && !slots.some(own)) return { scene: null, carZones: ZONES.slice(), car: () => true };
    const slot = (z, p) => l.zones[z + ':' + p] || l.zones[z] || l.zones['all:' + p] || cab;
    ZONES.forEach((z) => { if (slot(z, 'upper') === 'car' && slot(z, 'lower') === 'car') carZones.push(z); });
    const car = (light) => at(light) === 'car';
    // nothing of a slot's own: the look's paint for all
    if (!slots.length && own(cab)) {
        const sc = paintScene(cab);
        return { scene: Object.assign(sc, { pick: () => firstOf(cab) }), carZones, car: null };
    }
    const moving = (p) => own(p) && paintScene(p).kind !== 'solid';
    const fill = own(cab) ? firstOf(cab) : { rgb: [0, 0, 0], bright: 0 };
    const pick = (light) => { const v = at(light); return own(v) ? firstOf(v) : null; };
    if (!moving(cab) && !slots.some((v) => moving(slotPaint(l, v)))) {
        return { scene: { kind: 'solid', upper: fill, lower: fill, speed: l.speed, pick }, carZones, car };
    }
    // each light its own scene, kept per light (lights.js asks every frame)
    const subs = new Map();
    const sub = (light) => {
        if (!subs.has(light)) { const v = at(light); subs.set(light, own(v) ? paintScene(v) : null); }
        return subs.get(light);
    };
    return { scene: { kind: 'mix', upper: fill, lower: fill, speed: l.speed, pick, sub }, carZones, car };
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

/** Two looks that show the same (a saved one and the one edited). */
const sameLook = (a, b) => JSON.stringify(cleanLook(a)) === JSON.stringify(cleanLook(b));

module.exports = { powerOf, sameLook, createLooks, lookFor, sceneOf, colourOf, cabinPaint, slotOfLight, slotPaint, paintScene, firstOf, cleanPaint, lightId, blendTo, defaultSet, cleanLook, cleanSet, ANIMS, ANIM_NAMES, SPEED_NAMES,
    MAX_COLORS, MAX_PRESETS, PARTS, PART_NAMES, SLOTS };
