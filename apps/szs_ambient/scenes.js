'use strict';
/**
 * scenes.js - what each light shows at a moment. Pure: a scene and a light in, { rgb, bright } out.
 *
 * A scene: { kind, upper: { rgb, bright }, lower: { rgb, bright }, speed }
 *   solid      upper and lower lights each their own colour (the same colour for both: one colour)
 *   breathing  the colour slowly brighter and dimmer
 *   rainbow    the whole cabin through every colour
 *   fade       slowly from the upper colour to the lower one and back
 *   wave       a band of colour rolling from one side of the cabin to the other (bus by bus)
 *   welcome    a sweep of the colour from the dash to the rear, once (then solid)
 *   pulse      red for 1.5 s, then the colour (Sport)
 * speed: 1 slow, 2 normal, 3 fast.
 */
const KINDS = ['solid', 'breathing', 'rainbow', 'fade', 'wave'];
const ONCE = { welcome: 2600, pulse: 2000, blend: 1500 };      // (blend: szs_ambient's change from one look to the next)
const NAMES = { solid: 'Solid', breathing: 'Breathing', rainbow: 'Rainbow', fade: 'Smooth fade', wave: 'Colour wave', welcome: 'Welcome sweep', pulse: 'Sport pulse' };
const PERIOD = { 1: 1.6, 2: 1, 3: 0.55 };      // x the base time of each animation

function hsv(h, s, v) {
    const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return [Math.round(f(5) * 255), Math.round(f(3) * 255), Math.round(f(1) * 255)];
}
function hueOf(rgb) {
    const [r, g, b] = rgb.map((x) => x / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (!d) return 0;
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
}
/** A hue picked on the ring: within 5 degrees of red, yellow, green, cyan, blue or magenta, exactly that one (a
 * finger is not that precise, and a little green in a red shows orange on the car's LEDs); others as they are. */
function snapHue(h) {
    const s = (Math.round(h / 60) * 60) % 360;
    return Math.abs(((h - s + 540) % 360) - 180) <= 5 ? s : (h + 360) % 360;
}
/** The < / > buttons: the next multiple of 15 degrees (d +-15), so red, green and blue come up exactly. */
const stepHue = (h, d) => ((Math.round((h + d) / 15) * 15) % 360 + 360) % 360;
const mix = (a, b, f) => a.map((x, i) => Math.round(x + (b[i] - x) * f));
const hex = (rgb) => '#' + rgb.map((x) => ('0' + Math.max(0, Math.min(255, x | 0)).toString(16)).slice(-2)).join('');

/** The time a once-only scene lasts (ms), 0 for one that runs on. */
const lasts = (scene) => ONCE[scene && scene.kind] || 0;
/** Whether a scene moves (the lights are written over and over). */
const moves = (scene) => !!scene && scene.kind !== 'solid';
/** Whether one light moves in a scene (a mix: only the lights whose own part moves). */
const movesAt = (scene, light) => (!!scene && scene.kind === 'mix' ? moves(scene.sub && scene.sub(light)) : moves(scene));

/*
 * The decor lights (the strip under each door's accent, the dash decor, the console decor) are upper lights; with the
 * setting decorWith = 'lower' they go with the lower ones, as BMW's own menu has them (a G01: upper = the door lines,
 * lower = decor, footwells, pockets, #140).
 */
let decorLower = false;
function setDecor(v) { decorLower = v === 'lower'; }
const partOf = (light) => (light.part === 'upper' && decorLower && /\bdecor\b/i.test(light.name || '') ? 'lower' : light.part);

/*
 * Breathing, as a share of the brightness: 45..100 %. The car takes ~1.5 whole-cabin frames a second, so every frame
 * is a step; to keep the steps small they are all the same size to the eye: the brightness goes up and down evenly in
 * time (no fast middle, as a cosine has) and by the same ratio each step (the eye sees ratios, so a step at 45 % looks
 * as big as at 100 %). 20 s a breath (MEDIUM; ~11 s FAST, ~32 s SLOW): ~15 steps each way, each ~5.5 % of the light.
 * (It was a cosine over 14 s: up to ~11 % at once in the middle.)
 */
const BREATH_LOW = 0.45;
const breath = (t, k) => {
    const ph = (t / (20000 * k)) % 1, tri = 1 - Math.abs(2 * ph - 1);
    return BREATH_LOW * Math.pow(1 / BREATH_LOW, tri);
};

/** What a light shows: the scene, the light ({ part, name, y }), t ms since the scene started. */
function lightAt(scene, light, t) {
    // (szs_ambient: a zone with its own colour, scene.pick(light) -> { rgb, bright } or null for the scene's)
    const own = (scene.pick && scene.pick(light)) || scene[partOf(light) === 'upper' ? 'upper' : 'lower'] || scene.upper;
    const base = scene.upper, k = PERIOD[scene.speed] || 1;
    switch (scene.kind) {
    case 'breathing':
        return { rgb: own.rgb, bright: Math.round(own.bright * breath(t, k)) };
    case 'rainbow':
        return { rgb: hsv((t / (12000 * k) * 360) % 360, 1, 1), bright: base.bright };
    case 'fade': {
        const f = 0.5 - 0.5 * Math.cos(2 * Math.PI * t / (8000 * k));
        return { rgb: mix(scene.upper.rgb, scene.lower.rgb, f), bright: Math.round(scene.upper.bright + (scene.lower.bright - scene.upper.bright) * f) };
    }
    case 'wave': {
        // the base colour's hue, a band 120 degrees wide rolling from one LIN bus to the other (on a G20 the passenger's
        // doors, then the dash and the driver's doors): every light of a bus one colour, so a frame is one write a bus
        // (NAD 0) and the wave stays smooth; a light without a bus (the picture's) by where it sits, front to rear
        const at = typeof light.bus === 'number' ? light.bus * 0.25 : light.y;
        const h = hueOf(base.rgb) + 60 * Math.sin(2 * Math.PI * (t / (5000 * k) - at));
        return { rgb: hsv((h + 360) % 360, 1, 1), bright: base.bright };
    }
    case 'welcome': {
        // the lights come on from the dash to the rear
        const front = t / ONCE.welcome * 1.4 - 0.2, f = Math.max(0, Math.min(1, (front - light.y) / 0.2));
        return { rgb: own.rgb, bright: Math.round(own.bright * f) };
    }
    case 'cycle': {
        // (szs_ambient) the driver's own colours one after the other, each flowing into the next, round and round:
        // scene.colors [{ rgb, bright } x 2..5], each held and blended over 5 s (speed 1: x1.6, 3: x0.55)
        const cs = scene.colors && scene.colors.length ? scene.colors : [own];
        if (cs.length === 1) return cs[0];
        const step = 5000 * k, pos = (t / step) % cs.length, i = Math.floor(pos), f0 = pos - i;
        const f = 0.5 - 0.5 * Math.cos(Math.PI * f0), a = cs[i], b = cs[(i + 1) % cs.length];
        return { rgb: mix(a.rgb, b.rgb, f), bright: Math.round(a.bright + (b.bright - a.bright) * f) };
    }
    case 'blend': {
        // (szs_ambient) from what the light showed (scene.from(light)) to the next look's colour, eased, once
        const was = (scene.from && scene.from(light)) || { rgb: [0, 0, 0], bright: 0 };
        const f = 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, t / ONCE.blend)));
        return { rgb: mix(was.rgb, own.rgb, f), bright: Math.round(was.bright + (own.bright - was.bright) * f) };
    }
    case 'mix': {
        // (szs_ambient) each light its own scene (a zone with its own effect): scene.sub(light) -> a scene | null
        const sc = scene.sub && scene.sub(light);
        return sc ? lightAt(sc, light, t) : { rgb: [0, 0, 0], bright: 0 };
    }
    case 'pulse': {
        // one long red: the lights are written one after the other, quick flashes would never reach them all
        return t < 1500 ? { rgb: [255, 0, 0], bright: 100 } : own;
    }
    default:
        return own;
    }
}

module.exports = { KINDS, NAMES, lightAt, setDecor, partOf, lasts, moves, movesAt, hsv, hueOf, snapHue, stepHue, hex, mix };
