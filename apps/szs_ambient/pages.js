'use strict';
/**
 * pages.js - the centre screen (1600 x 520), made to be used without reading: pictures, colours and the car's own
 * mode names instead of words. On the left a rail of three pictures picks the page:
 *
 *   bulb      the light. Top to bottom, in the order a driver decides:
 *             1 one look always (a dot) or a look by driving mode (a gauge), and which look is edited (a house for
 *               everyday, the car's mode names; a chain link: the mode goes with everyday until it is changed)
 *             2 where: the cabin's zones as small maps (the zone lit in its colour), then the lines / the lit trim
 *               and every light of the zone as a numbered dot in its colour
 *             3 the effect of what is chosen (still, breathing, cycling) and its speed (chevrons), the car's own
 *               colour (a car), the brightness (ten steps between two suns)
 *             4 the colour: 32 swatches; when cycling, a tap adds the colour (numbered, up to 8), the row below shows
 *               the cycle, a bin clears it
 *   bookmark  saved looks: a card each with its map in its colours (tap: put it on), a plus to save the look edited
 *   person    one set of colours for every driver (two people) or one for each BMW profile (one person), the
 *             profiles, back to the start (a bin, tapped twice)
 *
 * Every button is a cv.target (a tap, or the iDrive controller turned onto it and pressed), registered in the order
 * above, so the knob goes the way the page reads. Pure drawing: the model comes from main.js, the buttons call m.act.*.
 *   draw(tab, cv, theme, m)     TABS     SWATCHES     colorAt(look, light, t)
 */
const G = require('./kit/gauges');
const Z = require('./zones');
const D = require('./drive');
const S = require('./scenes');
const L = require('./looks');
const I = require('./icons');

const TABS = ['AMBIENT'];
const W = 1600, H = 520, TOP = 56, M = 24;
const C = { bg: '#05070a', card: '#10141b', raised: '#1a202a', line: '#262d39', text: '#eef2f7', sub: '#8d97a6', dim: '#566070',
    sel: '#4d9fff', warn: '#e0a14b', bad: '#e5585a', ok: '#5fcf8a' };
/** The colours to pick: 24 hues round the wheel, then whites and soft tones. */
const SWATCHES = [];
for (let h = 0; h < 360; h += 15) SWATCHES.push(S.hsv(h, 1, 1));
[[255, 255, 255], [255, 196, 130], [190, 225, 255], [0, 70, 255], [255, 150, 200], [150, 255, 200], [190, 160, 255], [255, 210, 90]]
    .forEach((c) => SWATCHES.push(c));

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hex2 = (x) => ('0' + clamp(Math.round(x), 0, 255).toString(16)).slice(-2);
const hexOf = (rgb) => '#' + rgb.map(hex2).join('');
const alpha = (hex, a) => hex + hex2(a * 255);
/** What a colour looks like on the screen at its brightness (never quite black, so a dim light still shows). */
const shown = (c) => { const k = 0.25 + 0.75 * clamp(c.bright, 0, 100) / 100; return hexOf(c.rgb.map((x) => x * k)); };
// small bold captions: the font's space is narrow, so a word gap is two spaces
const text = (cv, s, x, y, size, c, align, font) => cv.text(size <= 13 && font === 'bold' ? String(s).replace(/ /g, '  ') : String(s), x, y, size, c, { align: align || 'left', font: font || 'label' });
const same = (a, b) => !!a && !!b && a.rgb.every((x, i) => Math.abs(x - b[i]) < 4);
const isLight = (zone) => typeof zone === 'string' && zone.indexOf('light:') === 0;

/** The colour one light shows from a look at t ms: { rgb, bright } | 'car' (the car's own colour). */
function colorAt(look, light, t) {
    if (!look) return 'car';
    const p = L.colourOf(look, light, Z.zoneOf, S.partOf(light));
    return p === 'car' ? 'car' : S.lightAt(L.paintScene(p), light, t || 0);
}
/** A light standing for each zone (a zone's map lights in the colour this light shows). */
const REP = { dash: { name: 'Dash line centre', part: 'upper' }, front: { name: 'Driver front door line', part: 'upper' },
    rear: { name: 'Driver rear door line', part: 'upper' }, console: { name: 'Console line driver front', part: 'upper' },
    footwell: { name: 'Footwell driver front', part: 'lower' }, roof: { name: 'Sunroof front left', part: 'upper' } };
/** The lights the car has (set by draw: the cabin maps and strips show what they really show, a light of its own included). */
let LIVE = [];
/** The colour most of a zone's lights show at t (none known: the zone's sample light). */
function zoneColor(look, z, t) {
    const ls = LIVE.filter((l) => Z.zoneOf(l) === z);
    if (!ls.length) return colorAt(look, REP[z], t);
    const count = {}, by = {};
    ls.forEach((l) => { const c = colorAt(look, l, t), k = c === 'car' ? 'car' : c.rgb.join() + '/' + c.bright; count[k] = (count[k] || 0) + 1; by[k] = c; });
    return by[Object.keys(count).sort((a, b) => count[b] - count[a])[0]];
}
/** The colour most of the cabin's lights show at t ('car': the car's own). */
function cabinColor(look, t) {
    const ls = LIVE.length ? LIVE : Object.keys(REP).map((z) => REP[z]);
    const count = {}, by = {};
    ls.forEach((l) => { const c = colorAt(look, l, t), k = c === 'car' ? 'car' : c.rgb.join() + '/' + c.bright; count[k] = (count[k] || 0) + 1; by[k] = c; });
    const top = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
    return top ? by[top] : 'car';
}
const hexOrDim = (c) => (c === 'car' || !c ? C.dim : shown(c));
const zoneHex = (look, z, t) => { const c = zoneColor(look, z, t); return c === 'car' ? '#7a8494' : shown(c); };

/* ---------- small parts ---------- */
/** A tile with a picture: on (blue), off; run on a tap. */
function tile(cv, x, y, w, h, on, draw, run, key, o) {
    const opt = o || {};
    cv.roundRect(x, y, w, h, 16, on ? alpha(C.sel, 0.25) : C.raised);
    if (on) cv.strokeRoundRect(x, y, w, h, 16, 2.5, C.sel);
    const lb = opt.label ? 15 : 0, s = Math.min(w, h - lb) * (opt.k || 0.7);
    draw(x + (w - s) / 2, y + (h - lb - s) / 2 + (lb ? 3 : 0), s, opt.off ? C.dim : on ? '#ffffff' : C.text);
    if (lb) text(cv, opt.label, x + w / 2, y + h - 6, 11, opt.off ? C.dim : on ? '#ffffff' : C.sub, 'center', 'bold');
    if (run && !opt.off && cv.target) cv.target(x, y, w, h, run, key, 16);
}
/** A glowing swatch ('car': a ring: the car's own colour). */
function swatch(cv, x, y, r, c) {
    if (!c || c === 'car') { cv.circle(x, y, r, C.dim); cv.circle(x, y, r * 0.5, C.card); return; }
    cv.circle(x, y, r + 5, alpha(shown(c), 0.22));
    cv.circle(x, y, r, shown(c));
}
/** A strip lit the way a look lights the cabin at t: a part for each zone (dash, doors, console, footwell, roof) in its colour, a cycle flowing along it. */
function strip(cv, x, y, w, h, look, t) {
    const zs = Z.ZONES, n = 24;
    for (let i = 0; i < n; i++) {
        const c = zoneColor(look, zs[Math.floor(i * zs.length / n)], (t || 0) + i * 260);
        cv.fillRect(x + i * w / n, y, Math.ceil(w / n) + 1, h, c === 'car' ? '#4a5260' : shown(c));
    }
}
/** Two taps to do it (a red check after the first, for 4 s). */
const armed = {};
function twoTap(m, key, run) {
    return () => {
        if (armed[key] && Date.now() - armed[key] < 4000) { delete armed[key]; run(); return; }
        armed[key] = Date.now();
        m.act.view(m.view);
    };
}
const isArmed = (key) => !!armed[key] && Date.now() - armed[key] < 4000;

/**
 * The big switch: one look always (left: a dot over one colour) or a look by driving mode (right: a gauge over the
 * colours of three modes). The chosen half lit blue, a knob on it; a tap on a half chooses it.
 */
function modeSwitch(cv, x, y, w, h, m) {
    const set = m.set, on = set.modesOn, half = w / 2;
    cv.roundRect(x, y, w, h, h / 2, C.card);
    cv.strokeRoundRect(x, y, w, h, h / 2, 2, C.line);
    cv.roundRect(x + (on ? half : 0) + 4, y + 4, half - 8, h - 8, (h - 8) / 2, C.sel);
    const ic = Math.min(h * 0.42, 34), iy = y + 5;
    I.one(cv, x + half / 2 - ic / 2, iy, ic, on ? C.sub : '#ffffff');
    I.modes(cv, x + half + half / 2 - ic / 2, iy, ic, on ? '#ffffff' : C.sub);
    text(cv, 'ONE LOOK', x + half / 2, y + h - 21, 12, on ? C.sub : '#ffffff', 'center', 'bold');
    text(cv, 'BY DRIVE MODE', x + half + half / 2, y + h - 21, 12, on ? '#ffffff' : C.sub, 'center', 'bold');
    const by = y + h - 13, bw = half * 0.5;
    const c0 = hexOrDim(cabinColor(set.base, m.t));
    cv.roundRect(x + half / 2 - bw / 2, by, bw, 6, 3, c0);
    ['sportplus', 'base', 'electric'].forEach((k, i) => {
        const lk = k === 'base' ? set.base : set.modes[k] || set.base, c = hexOrDim(cabinColor(lk, m.t));
        cv.roundRect(x + half + half / 2 - bw / 2 + i * (bw / 3), by, bw / 3 - 4, 6, 3, c);
    });
    if (cv.target) {
        cv.target(x, y, half, h, () => m.act.modesOn(false), 'modesOn:0', h / 2);
        cv.target(x + half, y, half, h, () => m.act.modesOn(true), 'modesOn:1', h / 2);
    }
}

/** Short English captions under the pictures. */
const ZONE_LABEL = { all: 'WHOLE CABIN', dash: 'DASH', front: 'FRONT DOORS', rear: 'REAR DOORS', console: 'CONSOLE', footwell: 'FOOTWELL', roof: 'ROOF / OTHER' };
const SPEED_LABEL = { 1: 'SLOW', 2: 'MEDIUM', 3: 'FAST' };

/* ---------- the rail ---------- */
const VIEWS = [['look', I.bulb, 'LIGHT'], ['presets', I.bookmark, 'SAVED'], ['profile', I.person, 'DRIVER'], ['power', I.bolt, 'POWER']];
function rail(cv, m) {
    VIEWS.forEach((v, i) => tile(cv, 16, TOP + 18 + i * 92, 76, 80, m.view === v[0], (x, y, s, c) => v[1](cv, x, y, s, c), () => m.act.view(v[0]), 'view:' + v[0], { k: 0.62, label: v[2] }));
    cv.fillRect(106, TOP + 16, 1, H - TOP - 32, C.line);
}

/* ---------- the light ---------- */
const X0 = 124, RIGHT = W - M, SPAN = RIGHT - X0;
/** One look always, or by driving mode, and which look is edited (LIGHT and POWER). */
function lookHeader(cv, m) {
    const a = m.act, t = m.t, set = m.set;
    const ya = TOP + 14;
    modeSwitch(cv, X0, ya, 250, 66, m);
    const mx = X0 + 266;
    if (set.modesOn) {
        const keys = ['base'].concat(m.modes), cw = (RIGHT - mx - (keys.length - 1) * 8) / keys.length;
        keys.forEach((k, i) => {
            const x = mx + i * (cw + 8), on = m.edit === k, lk = k === 'base' ? set.base : set.modes[k] || set.base;
            cv.roundRect(x, ya, cw, 66, 14, on ? alpha(C.sel, 0.25) : C.raised);
            if (on) cv.strokeRoundRect(x, ya, cw, 66, 14, 2.5, C.sel);
            if (k === 'base') {
                I.home(cv, x + cw / 2 - 13, ya + 3, 26, on ? '#ffffff' : C.text);
                text(cv, 'EVERYDAY', x + cw / 2, ya + 40, 11, on ? '#ffffff' : C.sub, 'center', 'bold');
            }
            else text(cv, D.NAMES[k].toUpperCase().replace('INDIVIDUAL', 'IND.'), x + cw / 2, ya + 28, 16, on ? '#ffffff' : C.text, 'center', 'bold');
            strip(cv, x + 14, ya + 46, cw - 28, 8, lk, t);
            if (k !== 'base' && !set.modes[k]) I.link(cv, x + cw - 30, ya + 4, 24, C.sub);
            if (k === m.mode) cv.circle(x + 14, ya + 14, 6, C.ok);
            if (cv.target) cv.target(x, ya, cw, 66, () => a.edit(k), 'edit:' + k, 14);
        });
    } else {
        cv.roundRect(mx, ya, RIGHT - mx, 66, 14, C.raised);
        I.home(cv, mx + 14, ya + 14, 38, C.text);
        text(cv, 'SAME IN EVERY MODE', mx + 70, ya + 22, 12, C.sub, 'left', 'bold');
        strip(cv, mx + 70, ya + 32, RIGHT - mx - 94, 14, set.base, t);
    }
}
function lookPage(cv, m) {
    const a = m.act, t = m.t;
    // 1. one look always, or by driving mode; which look
    lookHeader(cv, m);
    const look = m.look;

    // 2. where: the zones as maps, then the lines / the lit trim, and every light of the zone
    const yb = TOP + 96, zones = ['all'].concat(Z.ZONES), zw = (SPAN - (zones.length - 1) * 10) / zones.length;
    const lights = m.lights || [], one = isLight(m.zone);
    zones.forEach((z, i) => {
        const x = X0 + i * (zw + 10), on = m.list === z && !one, near = m.list === z && one;
        cv.roundRect(x, yb, zw, 96, 16, on ? alpha(C.sel, 0.25) : near ? alpha(C.sel, 0.1) : C.raised);
        if (on || near) cv.strokeRoundRect(x, yb, zw, 96, 16, on ? 2.5 : 1.5, on ? C.sel : alpha(C.sel, 0.5));
        I.cabin(cv, x + zw / 2 - 23, yb + 6, 46, 70, (zz) => (z === 'all' || zz === z ? zoneHex(look, zz, t) : null));
        const n = z === 'all' ? lights.length : Z.lightsIn(lights, z).length;
        text(cv, n, x + zw - 14, yb + 89, 13, n ? C.sub : C.dim, 'right', 'bold');
        text(cv, ZONE_LABEL[z], x + 14, yb + 89, 11, on ? '#ffffff' : C.sub, 'left', 'bold');
        if (cv.target) cv.target(x, yb, zw, 96, () => a.zone(z), 'zone:' + z, 16);
    });
    const yc = TOP + 202;
    [['all', I.both, 'ALL'], ['upper', I.line, 'LINES'], ['lower', I.glow, 'GLOW']].forEach((p, i) => {
        tile(cv, X0 + i * 70, yc, 62, 50, !one && m.part === p[0], (x, y, s, c) => p[1](cv, x, y, s, c), () => a.part(p[0]), 'part:' + p[0], { k: 0.9, off: one, label: p[2] });
    });
    // the lights of the zone, numbered, in their colours (the sample's are not the car's: shown, not picked)
    const ls = m.list === 'all' ? lights : Z.lightsIn(lights, m.list), dx = X0 + 230, room = Math.floor((RIGHT - 64 - dx) / 38);
    ls.slice(0, room).forEach((l, i) => {
        const x = dx + i * 38 + 17, y = yc + 25, id = L.lightId(l), sel = one && m.zone === 'light:' + id;
        const c = colorAt(look, l, t);
        if (sel) cv.circle(x, y, 19, '#ffffff');
        swatch(cv, x, y, 14, c);
        text(cv, i + 1, x, y + 5, 12, c !== 'car' && c.rgb[0] + c.rgb[1] * 1.4 > 330 ? '#000000' : '#ffffff', 'center', 'bold');
        if (m.lightsFrom !== 'sample' && id && cv.target) cv.target(x - 17, y - 20, 34, 40, () => a.light(id), 'light:' + id, 17);
    });
    // its own taken away: back to what the rest of the cabin shows
    if (m.own && (m.zone !== 'all' || m.part !== 'all')) tile(cv, RIGHT - 52, yc, 52, 50, false, (x, y, s, c) => I.undo(cv, x, y, s, c), a.zoneReset, 'zoneReset', { k: 0.85, label: 'RESET' });

    // 3. the effect, its speed, the car's own colour; the brightness
    const yd = TOP + 260, p = m.paint, anim = p === 'car' ? null : p.anim;
    const cyc = p !== 'car' && p.colors && p.colors.length >= 2 ? p.colors.slice(0, 3).map(shown) : null;
    // SOLID or CYCLE, and BREATHE on / off over either
    const breathing = anim === 'breathing' || (anim === 'cycle' && !!p.breathe);
    [['solid', I.solid, 'SOLID'], ['cycle', I.cycle, 'CYCLE']].forEach((e, i) => {
        const sel = e[0] === 'solid' ? anim === 'solid' || anim === 'breathing' : anim === e[0];
        tile(cv, X0 + i * 86, yd, 78, 56, sel, (x, y, s, c) => e[1](cv, x, y, s, c, e[0] === 'cycle' ? cyc : null), () => a.anim(e[0]), 'anim:' + e[0], { k: 0.82, label: e[2] });
    });
    tile(cv, X0 + 2 * 86 + 10, yd, 78, 56, breathing, (x, y, s, c) => I.breathe(cv, x, y, s, c), a.breathe, 'breathe', { k: 0.82, label: breathing ? 'BREATHE ON' : 'BREATHE' });
    let x = X0 + 3 * 86 + 28;
    if (anim && anim !== 'solid') {
        [1, 2, 3].forEach((sp) => { tile(cv, x, yd, 64, 56, p.speed === sp, (xx, y, s, c) => I.chevrons(cv, xx, y, s, c, sp), () => a.speed(sp), 'speed:' + sp, { k: 0.8, label: SPEED_LABEL[sp] }); x += 72; });
        x += 18;
    }
    tile(cv, x, yd, 78, 56, p === 'car', (xx, y, s, c) => I.car(cv, xx, y, s, c), a.carColor, 'car', { k: 0.82, label: 'BMW COLOR' });
    // brightness: ten steps between a small and a big sun
    // its colour: what the slot shows (the whole cabin: what most of its lights show)
    const cab = m.zone === 'all' && m.part === 'all' ? cabinColor(look, t) : null, barRgb = cab && cab !== 'car' ? cab.rgb : p !== 'car' ? p.rgb : null;
    const bw = 34, bx = RIGHT - 10 * (bw + 4) - 44, lvl = p === 'car' ? 0 : Math.round(p.bright / 10);
    I.sunSmall(cv, bx - 48, yd + 8, 40, p === 'car' ? C.dim : C.sub);
    text(cv, 'BRIGHTNESS', bx, yd + 12, 11, p === 'car' ? C.dim : C.sub, 'left', 'bold');
    for (let i = 1; i <= 10; i++) {
        const sx = bx + (i - 1) * (bw + 4), on = i <= lvl, hgt = 18 + i * 3.4;
        cv.roundRect(sx, yd + 56 - hgt, bw, hgt, 6, on ? (p !== 'car' ? shown({ rgb: barRgb, bright: 100 }) : C.dim) : C.raised);
        if (p !== 'car' && cv.target) cv.target(sx, yd, bw, 56, () => a.bright(i * 10), 'bright:' + i, 6);
    }
    I.sunBig(cv, RIGHT - 42, yd + 6, 44, p === 'car' ? C.dim : C.sub);

    // 4. the colours (cycling: a tap adds or takes one, numbered in order)
    const ye = TOP + 334, cols = 16, sw = (SPAN - (cols - 1) * 8) / cols, sh = 40;
    const seq = anim === 'cycle' ? p.colors || [] : null;
    SWATCHES.forEach((rgb, i) => {
        const sx = X0 + (i % cols) * (sw + 8), sy = ye + Math.floor(i / cols) * (sh + 8);
        const at = seq ? seq.findIndex((c) => same(c, rgb)) : -1, times = seq ? seq.filter((c) => same(c, rgb)).length : 0;
        const on = seq ? at >= 0 : p !== 'car' && same(p, rgb);
        if (on) cv.roundRect(sx - 3, sy - 3, sw + 6, sh + 6, 12, '#ffffff');
        cv.roundRect(sx, sy, sw, sh, 10, hexOf(rgb));
        if (at >= 0) { cv.circle(sx + sw - 13, sy + 13, 10, '#000000'); text(cv, times > 1 ? 'x' + times : at + 1, sx + sw - 13, sy + 18, 13, '#ffffff', 'center', 'bold'); }
        if (cv.target) cv.target(sx, sy, sw, sh, () => a.color(rgb), 'sw:' + i, 10);
    });
    if (seq) {
        // the cycle in order: a chip for each colour (a tap takes that one out)
        const ys = ye + 2 * (sh + 8) + 2, sw2 = SPAN - 60, n = Math.max(seq.length, 1), cw2 = sw2 / n;
        if (!seq.length) cv.roundRect(X0, ys, sw2, 24, 8, C.raised);
        seq.forEach((c, i) => {
            const cx = X0 + i * cw2, light = c.rgb[0] + c.rgb[1] * 1.4 > 330;
            cv.roundRect(cx + 2, ys, cw2 - 4, 24, 8, hexOf(c.rgb));
            text(cv, (i + 1) + '  x', cx + cw2 / 2, ys + 18, 13, light ? '#000000' : '#ffffff', 'center', 'bold');
            if (cv.target) cv.target(cx + 2, ys, cw2 - 4, 24, () => a.dropColor(i), 'drop:' + i, 8);
        });
        tile(cv, RIGHT - 52, ys - 6, 52, 34, false, (xx, y, s, c) => I.trash(cv, xx, y, s, c), a.clearColors, 'clear', { k: 1 });
    }
}

/* ---------- saved looks ---------- */
function presetsPage(cv, m) {
    const a = m.act, list = m.set.presets || [], cols = 4, gw = 16, cw = (SPAN - (cols - 1) * gw) / cols, ch = 196;
    const cells = [{ add: true }].concat(list.map((p, i) => ({ p, i })));
    cells.slice(0, L.MAX_PRESETS + 1).forEach((cell, k) => {
        const x = X0 + (k % cols) * (cw + gw), y = TOP + 20 + Math.floor(k / cols) * (ch + gw);
        if (k > 7) return;
        if (cell.add) {
            const full = list.length >= L.MAX_PRESETS;
            cv.roundRect(x, y, cw, ch, 20, C.card);
            cv.strokeRoundRect(x + 8, y + 8, cw - 16, ch - 16, 16, 2, full ? C.dim : alpha(C.sel, 0.6));
            I.bookmark(cv, x + cw / 2 - 52, y + ch / 2 - 30, 60, full ? C.dim : C.sel);
            I.plus(cv, x + cw / 2 + 4, y + ch / 2 - 22, 44, full ? C.dim : C.sel);
            text(cv, full ? 'FULL' : 'SAVE THIS LOOK', x + cw / 2, y + ch - 28, 13, full ? C.dim : C.sel, 'center', 'bold');
            if (!full && cv.target) cv.target(x, y, cw, ch, a.presetSave, 'presetSave', 20);
            return;
        }
        // the saved look on the look edited now: framed blue, IN USE; else a USE button (the card takes a tap too)
        const lk = cell.p.look, inUse = !!m.look && L.sameLook(lk, m.look);
        cv.roundRect(x, y, cw, ch, 20, inUse ? alpha(C.sel, 0.18) : C.card);
        if (inUse) cv.strokeRoundRect(x, y, cw, ch, 20, 3, C.sel);
        I.cabin(cv, x + 22, y + 18, 96, ch - 36, (z) => zoneHex(lk, z, m.t));
        text(cv, cell.i + 1, x + cw - 24, y + 52, 40, C.text, 'right', 'bold');
        strip(cv, x + 140, y + 84, cw - 164, 12, lk, m.t);
        const use = () => a.presetUse(cell.i);
        if (cv.target) cv.target(x, y, cw - 70, ch - 70, use, 'presetCard:' + cell.i, 20);
        tile(cv, x + 140, y + ch - 60, cw - 218, 46, inUse, (xx, yy, s, c) => I.check(cv, xx, yy, s, c), use, 'presetUse:' + cell.i, { k: 0.75, label: inUse ? 'IN USE' : 'USE' });
        const key = 'presetDrop:' + cell.i, arm = isArmed(key);
        tile(cv, x + cw - 64, y + ch - 60, 50, 46, arm, (xx, yy, s, c) => (arm ? I.check : I.trash)(cv, xx, yy, s, arm ? '#ffffff' : C.sub),
            twoTap(m, key, () => a.presetDrop(cell.i)), key, { k: 0.8 });
        if (arm) cv.strokeRoundRect(x + cw - 64, y + ch - 60, 50, 46, 16, 2.5, C.bad);
    });
}

/* ---------- drivers ---------- */
/** A driver's name to show: the BMW profile's name; the guest GUEST; a profile without one DRIVER and its number. */
function nameOf(name, id, guest) {
    if (guest || /\.guest$/i.test(String(id || ''))) return 'GUEST';
    if (name) return name;
    const n = /(\d+)$/.exec(String(id || ''));
    return n ? 'DRIVER ' + Number(n[1]) : 'DRIVER';
}
function profilePage(cv, m) {
    const a = m.act, p = m.profile;
    cv.roundRect(X0, TOP + 18, 420, 150, 20, C.card);
    I.person(cv, X0 + 24, TOP + 40, 100, m.key === 'shared' ? C.sub : C.sel);
    text(cv, p ? nameOf(p.name, p.id, p.guest) : '-', X0 + 140, TOP + 100, 30, C.text, 'left', 'bold');
    swatch(cv, X0 + 160, TOP + 134, 12, cabinColor(m.set.base, m.t));
    // one set for everybody, or one for each driver
    tile(cv, X0 + 450, TOP + 18, 150, 150, !m.perProfile, (x, y, s, c) => I.people(cv, x, y, s, c), () => { if (m.perProfile) a.perProfile(); }, 'per:0', { k: 0.6, label: 'SAME FOR ALL' });
    tile(cv, X0 + 612, TOP + 18, 150, 150, m.perProfile, (x, y, s, c) => I.person(cv, x, y, s, c), () => { if (!m.perProfile) a.perProfile(); }, 'per:1', { k: 0.6, label: 'EACH DRIVER' });
    // this driver's colours: one look always, or by driving mode
    modeSwitch(cv, X0 + 790, TOP + 60, 300, 72, m);
    // the drivers with colours of their own
    const list = m.names.filter((n) => n.key !== 'shared');
    list.slice(0, 6).forEach((n, i) => {
        const x = X0 + i * 200, y = TOP + 200;
        cv.roundRect(x, y, 186, 120, 18, n.key === m.key ? alpha(C.sel, 0.2) : C.raised);
        if (n.key === m.key) cv.strokeRoundRect(x, y, 186, 120, 18, 2, C.sel);
        swatch(cv, x + 93, y + 44, 22, n.look ? cabinColor(n.look, m.t) : n.color || 'car');
        text(cv, nameOf(n.name, n.key), x + 93, y + 100, 18, C.text, 'center', 'bold');
    });
    // back to the start colours: twice
    const arm = isArmed('reset');
    tile(cv, RIGHT - 120, H - 140, 120, 100, arm, (x, y, s, c) => (arm ? I.check : I.trash)(cv, x, y, s, arm ? '#ffffff' : C.sub), twoTap(m, 'reset', a.reset), 'reset', { k: 0.6, label: arm ? 'TAP AGAIN' : 'START OVER' });
    if (arm) cv.strokeRoundRect(RIGHT - 120, H - 140, 120, 100, 16, 3, C.bad);
}

/* ---------- POWER ---------- */
/**
 * The lights go toward one colour as the car pulls (the eDRIVE needle), smoothly, over whatever look is on: on / off,
 * that colour (the same 32 swatches), its brightness, and a live bar: the look's colour -> the power colour, filled as
 * far as the light goes now.
 */
function powerPage(cv, m) {
    const a = m.act, pw = m.power || { on: false, color: { rgb: [255, 0, 0], bright: 100 } }, on = !!pw.on;
    // which look (EVERYDAY or a drive mode): its own POWER
    lookHeader(cv, m);
    // on / off
    const y0 = TOP + 96;
    tile(cv, X0, y0, 150, 84, !on, (x, y, s, c) => I.solid(cv, x, y, s, c), () => a.powerOn(false), 'power:0', { k: 0.5, label: 'OFF' });
    tile(cv, X0 + 162, y0, 150, 84, on, (x, y, s, c) => I.bolt(cv, x, y, s, c), () => a.powerOn(true), 'power:1', { k: 0.6, label: 'ON' });
    // what it does, and now: from the look's colour to the power colour, as far as the light goes
    const bx = X0 + 340, bw = RIGHT - bx, from = cabinColor(m.look, m.t), to = pw.color;
    text(cv, 'ACCELERATE  =  THIS COLOR', bx, y0 + 14, 14, on ? C.text : C.sub, 'left', 'bold');
    const n = 30;
    for (let i = 0; i < n; i++) {
        const f = i / (n - 1), c = from === 'car' ? to : { rgb: S.mix(from.rgb, to.rgb, f), bright: from.bright + (to.bright - from.bright) * f };
        cv.fillRect(bx + i * bw / n, y0 + 28, Math.ceil(bw / n) + 1, 24, on ? shown(c) : alpha(shown(c), 0.35));
    }
    const live = m.edit === 'base' ? !m.set.modesOn || !m.mode || !m.set.modes[m.mode] : m.edit === m.mode;   // this look is on now
    const fx = bx + bw * Math.max(0, Math.min(1, live && on ? m.powerNow || 0 : 0));
    cv.roundRect(fx - 3, y0 + 22, 6, 36, 3, '#ffffff');
    text(cv, m.needle == null ? 'eDRIVE  -' : 'eDRIVE  ' + Math.round(m.needle) + ' %', bx, y0 + 76, 13, C.sub, 'left', 'bold');
    text(cv, live ? 'LIGHT  ' + Math.round((on ? m.powerNow || 0 : 0) * 100) + ' %' : 'NOT ON NOW', RIGHT, y0 + 76, 13, C.sub, 'right', 'bold');
    // its brightness
    const yd = TOP + 196, sbw = 34, sx0 = X0 + 60;
    I.sunSmall(cv, X0, yd + 8, 40, C.sub);
    const lvl = Math.round(to.bright / 10);
    for (let i = 1; i <= 10; i++) {
        const sx = sx0 + (i - 1) * (sbw + 4), hgt = 18 + i * 3.4;
        cv.roundRect(sx, yd + 56 - hgt, sbw, hgt, 6, i <= lvl ? shown({ rgb: to.rgb, bright: 100 }) : C.raised);
        if (cv.target) cv.target(sx, yd, sbw, 56, () => a.powerBright(i * 10), 'pbright:' + i, 6);
    }
    I.sunBig(cv, sx0 + 10 * (sbw + 4) + 6, yd + 6, 44, C.sub);
    // its colour
    const ye = TOP + 272, cols = 16, sw = (SPAN - (cols - 1) * 8) / cols, sh = 46;
    SWATCHES.forEach((rgb, i) => {
        const sx = X0 + (i % cols) * (sw + 8), sy = ye + Math.floor(i / cols) * (sh + 10);
        if (same(to, rgb)) cv.roundRect(sx - 3, sy - 3, sw + 6, sh + 6, 12, '#ffffff');
        cv.roundRect(sx, sy, sw, sh, 10, hexOf(rgb));
        if (cv.target) cv.target(sx, sy, sw, sh, () => a.powerColor(rgb), 'psw:' + i, 10);
    });
}

function banner(cv, m) {
    if (!m.notice) return;
    const w = W - 2 * M;
    cv.roundRect(M, H - 52, w, 40, 14, alpha(m.notice.color === 'bad' ? C.bad : C.warn, 0.94));
    text(cv, m.notice.text, M + w / 2, H - 26, 17, '#000000', 'center', 'bold');
}

function draw(tab, cv, theme, m) {
    const t = Object.assign({}, theme, { bg: C.bg, sel: C.sel, selText: C.text, dim: C.sub });
    cv.fillRect(0, 0, W, H, C.bg);
    m.theme = t;
    LIVE = m.lights || [];
    rail(cv, m);
    if (m.view === 'presets') presetsPage(cv, m);
    else if (m.view === 'profile') profilePage(cv, m);
    else if (m.view === 'power') powerPage(cv, m);
    else lookPage(cv, m);
    banner(cv, m);
    G.frame(cv, t, TABS, 0, [m.badge]);
}

module.exports = { draw, TABS, SWATCHES, colorAt, hexOf, shown, C };
