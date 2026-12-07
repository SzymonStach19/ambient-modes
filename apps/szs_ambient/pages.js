'use strict';
/**
 * pages.js - the centre screen (1600 x 520): on the left the cabin's zones with the colour each shows, and beside them
 * the lights of the zone chosen (all of them, the lines, the lit trim; tap one to colour only that one); on the right
 * the page of the tab, its steps numbered.
 *
 *   Wygląd       1 the look edited (Na co dzień or a driving mode), 2 where (the whole cabin, a zone, one light; all
 *                of it, its lines or its lit trim), 3 the colour (12 swatches, BMW's own, a colour bar of 24 hues,
 *                brightness), 4 the effect (Stały, Oddech, Przenikanie through the driver's own 2-5 colours) and its speed
 *   Zestawy      saved looks (every zone's and light's colour kept): save the look edited, put one on, delete
 *   Tryby jazdy  colours by driving mode on / off, a card per mode with its colour, the mode the car is in marked
 *   Profil       the BMW profile signed in, separate colours per profile on / off, the profiles known, reset
 *
 * Every button is a cv.target (a tap, or the iDrive controller turned onto it and pressed). Pure drawing: the model
 * comes from main.js, the buttons call m.act.*.
 *   draw(tab, cv, theme, m)     TABS     SWATCHES     colorAt(look, light, zoneOf)
 */
const G = require('./kit/gauges');
const Z = require('./zones');
const D = require('./drive');
const S = require('./scenes');
const { ANIMS, ANIM_NAMES, SPEED_NAMES, MAX_COLORS, MAX_PRESETS, PART_NAMES, sceneOf, colourOf, lightId } = require('./looks');

const TABS = ['Wygląd', 'Zestawy', 'Tryby jazdy', 'Profil'];
const W = 1600, H = 520, TOP = 56, M = 24;
const C = { bg: '#05070a', card: '#10141b', raised: '#1a202a', line: '#262d39', text: '#eef2f7', sub: '#8d97a6', dim: '#566070',
    sel: '#4d9fff', warn: '#e0a14b', bad: '#e5585a', ok: '#5fcf8a' };
/** The colour swatches: name, rgb. */
const SWATCHES = [['Czerwony', [255, 0, 0]], ['Pomarańczowy', [255, 80, 0]], ['Bursztyn', [255, 160, 0]], ['Żółty', [255, 230, 0]],
    ['Limonka', [140, 255, 0]], ['Zielony', [0, 255, 60]], ['Turkus', [0, 255, 190]], ['Błękit', [0, 200, 255]],
    ['Niebieski BMW', [0, 70, 255]], ['Fiolet', [120, 40, 255]], ['Róż', [255, 40, 170]], ['Biały', [255, 255, 255]]];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hex2 = (x) => ('0' + clamp(Math.round(x), 0, 255).toString(16)).slice(-2);
const hexOf = (rgb) => '#' + rgb.map(hex2).join('');
const alpha = (hex, a) => hex + hex2(a * 255);
/** What a colour looks like on the screen at its brightness (never quite black, so a dim light still shows). */
const shown = (c) => { const k = 0.25 + 0.75 * clamp(c.bright, 0, 100) / 100; return hexOf(c.rgb.map((x) => x * k)); };
const text = (cv, s, x, y, size, c, align, font) => cv.text(String(s), x, y, size, c, { align: align || 'left', font: font || 'label' });
const same = (a, b) => !!a && !!b && a.rgb.every((x, i) => Math.abs(x - b.rgb[i]) < 4);

/** The colour one light gets from a look: { rgb, bright } | 'car' (the car's own colour). t: ms, for a moving look. */
function colorAt(look, light, zoneOf, t) {
    if (!look) return 'car';
    if (look.anim === 'cycle' && look.colors && look.colors.length >= 2) return S.lightAt(sceneOf(look, zoneOf).scene, light, t || 0);
    return colourOf(look, light, zoneOf, S.partOf(light));
}

/* ---------- small parts ---------- */
function chip(cv, x, y, w, h, label, on, run, key, o) {
    const opt = o || {};
    cv.roundRect(x, y, w, h, h / 2, on ? alpha(C.sel, 0.22) : C.raised);
    if (on) cv.strokeRoundRect(x, y, w, h, h / 2, 2, C.sel);
    let tx = x + w / 2;
    if (opt.dot) {
        const dw = cv.textWidth(label, 17, { font: 'bold' }) + 26;
        const dx = x + (w - dw) / 2 + 8;
        if (opt.dot === 'car') { cv.circle(dx, y + h / 2, 8, C.dim); cv.circle(dx, y + h / 2, 4, C.raised); } else cv.circle(dx, y + h / 2, 8, opt.dot);
        tx = dx + 18 + (dw - 26) / 2;
    }
    text(cv, label, tx, y + h / 2 + 6, 17, on ? C.text : opt.muted ? C.sub : C.text, 'center', 'bold');
    if (opt.badge) {
        const bw = cv.textWidth(opt.badge, 11, { font: 'bold' }) + 12;
        cv.roundRect(x + w - bw - 6, y - 8, bw, 18, 9, C.ok);
        text(cv, opt.badge, x + w - bw / 2 - 6, y + 5, 11, '#04110a', 'center', 'bold');
    }
    if (run && cv.target) cv.target(x, y, w, h, run, key, h / 2);
}
function toggle(cv, x, y, label, on, run, key) {
    const w = 76, h = 40;
    text(cv, label, x, y + h / 2 + 7, 20, C.text, 'left', 'bold');
    const lw = cv.textWidth(label, 20, { font: 'bold' }) + 20, tx = x + lw;
    cv.roundRect(tx, y, w, h, h / 2, on ? C.sel : C.raised);
    cv.circle(on ? tx + w - h / 2 : tx + h / 2, y + h / 2, h / 2 - 5, on ? '#ffffff' : C.sub);
    text(cv, on ? 'WŁ.' : 'WYŁ.', tx + w + 14, y + h / 2 + 6, 16, on ? C.sel : C.sub, 'left', 'bold');
    if (run && cv.target) cv.target(x, y, lw + w, h, run, key, h / 2);
    return lw + w + 70;
}
/** A step's heading: its number in a blue disc, then what it is. */
function step(cv, n, label, x, y, color) {
    cv.circle(x + 10, y - 13, 10, C.sel);
    text(cv, n, x + 10, y - 8, 13, '#ffffff', 'center', 'bold');
    text(cv, label, x + 28, y - 8, 15, color || C.sub, 'left', 'bold');
}
function stepper(cv, x, y, label, value, minus, plus, key, signs) {
    const g = signs || ['<', '>'];
    const h = 48, b = 56;
    if (label) text(cv, label, x, y - 8, 15, C.sub, 'left', 'bold');
    cv.roundRect(x, y, b, h, 14, C.raised); text(cv, g[0], x + b / 2, y + 33, 28, C.text, 'center', 'bold');
    if (cv.target) cv.target(x, y, b, h, minus, key + '-', 14);
    cv.roundRect(x + b + 6, y, 132, h, 14, C.card); text(cv, value, x + b + 6 + 66, y + 31, 19, C.text, 'center', 'bold');
    cv.roundRect(x + b + 144, y, b, h, 14, C.raised); text(cv, g[1], x + b + 144 + b / 2, y + 33, 28, C.text, 'center', 'bold');
    if (cv.target) cv.target(x + b + 144, y, b, h, plus, key + '+', 14);
    return 2 * b + 150;
}

/* ---------- on the left: the zones, and the lights of the one chosen ---------- */
const ZL = { x: 24, y: TOP + 22, w: 246 };              // the zones
const LL = { x: 288, y: TOP + 14, w: 248, h: 440 };     // the lights of a zone
const isLight = (zone) => typeof zone === 'string' && zone.indexOf('light:') === 0;
const plural = (n) => n + (n === 1 ? ' listwa' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? ' listwy' : ' listew');
/** Whether a light is in what is being edited (zone: 'all' | zone | 'light:<id>', part: 'all' | 'upper' | 'lower'). */
function inEdit(l, zone, part) {
    if (isLight(zone)) return lightId(l) === zone.slice(6);
    if (zone && zone !== 'all' && Z.zoneOf(l) !== zone) return false;
    return !part || part === 'all' || S.partOf(l) === part;
}
/** A colour as a small glowing swatch ('car': a ring, the car's own colour). */
function swatch(cv, x, y, r, c) {
    if (!c || c === 'car') { cv.circle(x, y, r, C.dim); cv.circle(x, y, r * 0.5, C.card); return; }
    cv.circle(x, y, r + 5, alpha(shown(c), 0.22));
    cv.circle(x, y, r, shown(c));
}
function side(cv, m) {
    const look = m.cabinLook || m.look, lights = m.lights || [], editing = m.tab === 0 && m.cabinPick;
    const zone = editing ? m.cabinZone || 'all' : 'all', part = editing ? m.cabinPart || 'all' : 'all';
    const one = isLight(zone), target = one ? lights.filter((l) => lightId(l) === zone.slice(6))[0] : null;
    const listZone = one ? m.list || (target ? Z.zoneOf(target) : 'all') : zone;
    const cycling = look && look.anim === 'cycle' && look.colors && look.colors.length >= 2;
    // a cycle colours the whole cabin: nothing to pick by zone, part or light meanwhile
    const pickable = editing && !cycling;
    // the zones: each with the colour it shows, how many lights; tap: edit it
    text(cv, 'STREFY', ZL.x + 4, ZL.y - 6, 13, C.sub, 'left', 'bold');
    ['all'].concat(Z.ZONES).forEach((z, i) => {
        const y = ZL.y + 4 + i * 58, on = listZone === z, ls = z === 'all' ? lights : Z.lightsIn(lights, z);
        cv.roundRect(ZL.x, y, ZL.w, 52, 14, on ? alpha(C.sel, one ? 0.1 : 0.22) : C.card);
        if (on) cv.strokeRoundRect(ZL.x, y, ZL.w, 52, 14, 2, one ? alpha(C.sel, 0.5) : C.sel);
        const c = cycling ? colorAt(look, { name: '', y: 0 }, Z.zoneOf, m.t) : z === 'all' ? (look && look.color) || 'car' : ls.length ? colorAt(look, ls[0], Z.zoneOf, m.t) : (look && (look.zones[z] || look.color)) || 'car';
        swatch(cv, ZL.x + 28, y + 26, 11, c);
        const own = look && z !== 'all' && Object.keys(look.zones).some((k) => k === z || k.indexOf(z + ':') === 0);
        text(cv, z === 'all' ? 'Całe auto' : Z.ZONE_NAMES[z], ZL.x + 52, y + 24, 17, ls.length || z === 'all' ? C.text : C.dim, 'left', 'bold');
        text(cv, plural(ls.length) + (own ? ' · własny kolor' : ''), ZL.x + 52, y + 42, 12, C.sub);
        if (pickable && cv.target) cv.target(ZL.x, y, ZL.w, 52, () => m.act.zone(z), 'zl:' + z, 14);
    });
    if (m.lightsFrom === 'sample') text(cv, 'przykład - auto jeszcze nie podało listew', ZL.x + 4, H - 8, 12, C.warn);
    // beside them: the lights of the zone, or (other tabs) what shows now
    cv.roundRect(LL.x, LL.y, LL.w, LL.h, 20, C.card);
    const x = LL.x, w = LL.w;
    if (!editing) {
        text(cv, 'TERAZ ŚWIECI', x + 20, LL.y + 34, 13, C.sub, 'left', 'bold');
        text(cv, m.mode ? D.NAMES[m.mode] : 'Na co dzień', x + 20, LL.y + 70, 24, C.text, 'left', 'bold');
        const c = look && (cycling ? colorAt(look, { name: '', y: 0 }, Z.zoneOf, m.t) : look.color);
        swatch(cv, x + w / 2, LL.y + 170, 40, c || 'car');
        text(cv, look ? ANIM_NAMES[look.anim] : '', x + w / 2, LL.y + 250, 18, C.sub, 'center', 'bold');
        if (m.tab === 0) text(cv, 'Najpierw daj trybowi własny wygląd', x + w / 2, LL.y + 300, 14, C.warn, 'center');
        return;
    }
    text(cv, 'LISTWY', x + 18, LL.y + 28, 13, C.sub, 'left', 'bold');
    text(cv, listZone === 'all' ? 'Całe auto' : Z.ZONE_NAMES[listZone], x + w - 18, LL.y + 28, 13, C.text, 'right', 'bold');
    // all of them, only the lines, only the lit trim
    const pw = (w - 24 - 8) / 3;
    [['all', 'Wszystkie'], ['upper', 'Linie'], ['lower', 'Podśw.']].forEach((p, i) => {
        const px = x + 12 + i * (pw + 4), on = !one && !cycling && part === p[0], live = !one && !cycling;
        cv.roundRect(px, LL.y + 40, pw, 32, 16, on ? alpha(C.sel, 0.25) : C.raised);
        if (on) cv.strokeRoundRect(px, LL.y + 40, pw, 32, 16, 1.5, C.sel);
        text(cv, p[1], px + pw / 2, LL.y + 61, 13, live ? C.text : C.dim, 'center', 'bold');
        if (live && cv.target) cv.target(px, LL.y + 40, pw, 32, () => m.act.part(p[0]), 'part:' + p[0], 16);
    });
    // the lights, a page at a time: each its colour and name; tap: that light alone (again: back to the zone)
    const ls = listZone === 'all' ? lights : Z.lightsIn(lights, listZone);
    const rows = 9, pages = Math.max(1, Math.ceil(ls.length / rows));
    // the page asked for, or the one with the light picked
    const pickedAt = one ? ls.indexOf(target) : -1;
    const page = pickedAt >= 0 ? Math.floor(pickedAt / rows) : Math.min(pages - 1, Math.max(0, m.page || 0));
    const top = LL.y + 84;
    if (!ls.length) text(cv, 'auto nie zgłosiło tu listew', x + w / 2, top + 40, 14, C.dim, 'center');
    ls.slice(page * rows, page * rows + rows).forEach((l, i) => {
        const y = top + i * 34, lit = inEdit(l, zone, part), sel = one && lit, id = lightId(l);
        if (sel) { cv.roundRect(x + 10, y, w - 20, 30, 10, alpha(C.sel, 0.25)); cv.strokeRoundRect(x + 10, y, w - 20, 30, 10, 1.5, C.sel); }
        const c = colorAt(look, l, Z.zoneOf, m.t);
        if (c === 'car') { cv.circle(x + 26, y + 15, 6, C.dim); cv.circle(x + 26, y + 15, 3, C.card); } else cv.circle(x + 26, y + 15, 6, alpha(shown(c), lit ? 1 : 0.45));
        const nm = Z.lightName(l), cut = listZone !== 'all' && nm.indexOf(', ') > 0 ? nm.slice(nm.indexOf(', ') + 2) : nm;
        text(cv, cut.charAt(0).toUpperCase() + cut.slice(1), x + 40, y + 20, 13, lit ? C.text : C.sub, 'left', sel ? 'bold' : 'label');
        const own = m.look && id && m.look.lights && m.look.lights[id];
        if (own) text(cv, 'własny', x + w - 18, y + 20, 11, C.ok, 'right', 'bold');
        // (the sample's lights are not the car's: no colour of their own for them)
        if (pickable && id && m.lightsFrom !== 'sample' && cv.target) cv.target(x + 10, y, w - 20, 30, () => m.act.light(id), 'light:' + id, 10);
    });
    const by = LL.y + LL.h - 50;
    if (cycling) {
        text(cv, 'Przenikanie: cała kabina', x + w / 2, by + 16, 14, C.warn, 'center', 'bold');
        text(cv, 'strefy i listwy: przy Stały lub Oddech', x + w / 2, by + 34, 12, C.sub, 'center');
    } else if (pages > 1) {
        chip(cv, x + 16, by, 56, 36, '<', false, () => m.act.page(-1), 'page-');
        text(cv, (page + 1) + ' / ' + pages, x + w / 2, by + 24, 15, C.sub, 'center', 'bold');
        chip(cv, x + w - 72, by, 56, 36, '>', false, () => m.act.page(1), 'page+');
    } else if (m.own && !(zone === 'all' && part === 'all') && !cycling) {
        chip(cv, x + 16, by, w - 32, 36, 'Jak reszta kabiny', false, m.act.zoneReset, 'zoneReset', { muted: true });
    }
}

/* ---------- Wygląd ---------- */
function looksPage(cv, m) {
    const a = m.act, x0 = 580, right = W - M, span = right - x0;
    // 1. which look
    const keys = ['base'].concat(m.modes);
    const cw = Math.floor((span - (keys.length - 1) * 8) / keys.length);
    step(cv, 1, 'Wygląd dla', x0, TOP + 26);
    keys.forEach((k, i) => {
        const lk = k === 'base' ? m.set.base : m.set.modes[k];
        const dot = lk ? (lk.color ? shown(lk.color) : 'car') : C.dim;
        chip(cv, x0 + i * (cw + 8), TOP + 36, cw, 44, k === 'base' ? 'Na co dzień' : D.NAMES[k].replace('Individual', 'Ind.'), m.edit === k,
            () => a.edit(k), 'edit:' + k, { dot, muted: k !== 'base' && !lk, badge: k === m.mode ? 'TERAZ' : null });
    });
    if (m.edit !== 'base') chip(cv, right - 250, TOP + 4, 250, 24, 'Usuń własny wygląd trybu', false, a.dropLook, 'drop', { muted: true });
    // a mode with no look of its own: one button gives it one
    if (m.edit !== 'base' && !m.set.modes[m.edit]) {
        text(cv, D.NAMES[m.edit] + ' świeci teraz jak "Na co dzień".', x0, TOP + 150, 24, C.text, 'left', 'bold');
        text(cv, 'Daj mu własny wygląd, a potem wybierz strefy, kolor i efekt.', x0, TOP + 184, 18, C.sub);
        G.button(cv, Object.assign({}, m.theme, { sel: C.sel }), x0, TOP + 214, 0, 56, 'Własny wygląd dla ' + D.NAMES[m.edit], a.ownLook, { primary: true, key: 'own' });
        if (!m.set.modesOn) text(cv, 'Kolory wg trybu jazdy są wyłączone (zakładka Tryby jazdy).', x0, TOP + 320, 17, C.warn);
        return;
    }
    // 2. where: chosen on the left (a zone, its lines or lit trim, one light); said here in words
    step(cv, 2, 'Gdzie (wybierasz po lewej)', x0, TOP + 106);
    const one = isLight(m.zone), lt = one ? (m.lights || []).filter((l) => lightId(l) === m.zone.slice(6))[0] : null;
    const where = one ? (lt ? Z.lightName(lt) : 'jedna listwa') : (m.zone === 'all' ? 'Całe auto' : Z.ZONE_NAMES[m.zone]) +
        (m.part === 'upper' ? ' - tylko linie' : m.part === 'lower' ? ' - tylko podświetlenie' : ' - wszystkie listwy');
    cv.roundRect(x0, TOP + 114, span, 44, 14, C.raised);
    swatch(cv, x0 + 24, TOP + 136, 9, m.picking || 'car');
    text(cv, where, x0 + 46, TOP + 143, 19, C.text, 'left', 'bold');
    const cyc = m.look.anim === 'cycle' && m.look.colors.length >= 2;
    text(cv, cyc ? 'przenikanie: cała kabina' : m.own || (m.zone === 'all' && m.part === 'all') ? 'własny kolor' : 'jak reszta kabiny', right - 16, TOP + 142, 14, cyc ? C.warn : m.own ? C.ok : C.sub, 'right', 'bold');
    // 3. the colour: swatches and BMW's own (Przenikanie: a tap adds the colour to the cycle, a tap on one in it takes it out)
    const cycling = m.look.anim === 'cycle';
    const cur = m.picking;
    const sz = 62, gap = Math.floor((span - 13 * sz) / 12), sy = TOP + 182;
    step(cv, 3, cycling ? 'Kolory przenikania: dotknij, by dodać lub usunąć (2-' + MAX_COLORS + ', po kolei)' : 'Kolor', x0, sy - 4, cycling ? C.warn : null);
    SWATCHES.forEach((sw, i) => {
        const x = x0 + i * (sz + gap);
        const at = cycling ? m.look.colors.findIndex((c) => same(c, { rgb: sw[1] })) : -1;
        const on = cycling ? at >= 0 : cur && cur !== 'car' && same(cur, { rgb: sw[1] });
        if (on) cv.roundRect(x - 4, sy - 4, sz + 8, sz + 8, 18, C.text);
        cv.roundRect(x, sy, sz, sz, 14, hexOf(sw[1]));
        if (at >= 0) { cv.circle(x + sz - 12, sy + 12, 11, '#000000'); text(cv, at + 1, x + sz - 12, sy + 18, 14, '#ffffff', 'center', 'bold'); }
        if (cv.target) cv.target(x, sy, sz, sz, () => a.color(sw[1]), 'sw:' + i, 14);
    });
    const bx = x0 + 12 * (sz + gap);
    cv.roundRect(bx, sy, sz, sz, 14, C.raised);
    if (cur === 'car' && !cycling) cv.strokeRoundRect(bx - 4, sy - 4, sz + 8, sz + 8, 18, 3, C.text);
    text(cv, 'BMW', bx + sz / 2, sy + 30, 15, cycling ? C.dim : C.text, 'center', 'bold');
    text(cv, 'auto', bx + sz / 2, sy + 48, 12, C.sub, 'center');
    if (cv.target && !cycling) cv.target(bx, sy, sz, sz, a.carColor, 'sw:car', 14);
    // the colour bar (24 hues, a tap takes one) and the brightness; Przenikanie: the cycle as a strip of its colours
    const ry = TOP + 268;
    if (cycling) {
        const cs = m.look.colors, sw = right - x0 - 150;
        if (cs.length < 2) {
            cv.roundRect(x0, ry, sw, 48, 14, C.raised);
            text(cv, cs.length ? 'Dodaj jeszcze co najmniej jeden kolor' : 'Wybierz co najmniej dwa kolory', x0 + sw / 2, ry + 31, 18, C.sub, 'center', 'bold');
        } else {
            const n = 48;
            for (let i = 0; i < n; i++) {
                const v = S.lightAt({ kind: 'cycle', colors: cs, upper: cs[0], speed: 2 }, { y: 0 }, i / n * cs.length * 5000);
                cv.fillRect(x0 + i * sw / n, ry, Math.ceil(sw / n) + 1, 48, shown(v));
            }
            cs.forEach((c, i) => text(cv, i + 1, x0 + (i + 0.04) * sw / cs.length + 14, ry + 31, 17, '#000000', 'left', 'bold'));
        }
        chip(cv, right - 136, ry + 2, 136, 44, 'Wyczyść', false, a.clearColors, 'clear', { muted: true });
    } else {
        const c = cur && cur !== 'car' ? cur : null;
        const bw = span - 262 - 28, n = 24, segW = bw / n;
        const hue = c ? Math.round(m.hue / 15) % 24 : -1, grey = c && Math.max.apply(null, c.rgb) - Math.min.apply(null, c.rgb) < 30;
        for (let i = 0; i < n; i++) {
            const sx = x0 + i * segW;
            cv.fillRect(sx, ry + 6, Math.ceil(segW) + 1, 36, hexOf(S.hsv(i * 15, 1, 1)));
            if (cv.target) cv.target(sx, ry, segW, 48, () => a.hue(i * 15), 'hue:' + i, 4);
        }
        if (hue >= 0 && !grey) {
            const hx = x0 + (hue + 0.5) * segW;
            cv.roundRect(hx - 9, ry - 2, 18, 52, 6, '#ffffff');
            cv.roundRect(hx - 6, ry + 1, 12, 46, 4, hexOf(S.hsv(hue * 15, 1, 1)));
        }
        stepper(cv, right - 262, ry, null, c ? c.bright + ' %' : '-', a.dimmer, a.brighter, 'bright', ['-', '+']);
        text(cv, 'Jasność', right - 262, ry - 8, 15, C.sub, 'left', 'bold');
    }
    // 4. the effect (for the whole look) and its speed
    const ay = TOP + 366;
    step(cv, 4, 'Efekt', x0, ay - 4);
    const aw = 150;
    ANIMS.forEach((k, i) => chip(cv, x0 + i * (aw + 8), ay, aw, 44, ANIM_NAMES[k], m.look.anim === k, () => a.anim(k), 'anim:' + k));
    let ax = x0 + ANIMS.length * (aw + 8) + 24;
    if (m.look.anim !== 'solid') {
        text(cv, 'Tempo', ax, ay - 8, 15, C.sub, 'left', 'bold');
        [1, 2, 3].forEach((sp) => { chip(cv, ax, ay, 112, 44, SPEED_NAMES[sp], m.look.speed === sp, () => a.speed(sp), 'speed:' + sp); ax += 120; });
    }
}

/* ---------- Zestawy ---------- */
function presetsPage(cv, m) {
    const a = m.act, x0 = 580, right = W - M, span = right - x0;
    const list = m.set.presets || [];
    const forName = m.edit === 'base' ? 'Na co dzień' : D.NAMES[m.edit];
    text(cv, 'Zestaw zapamiętuje cały wygląd: kolory stref, linii i podświetlenia, pojedyncze listwy i efekt.', x0, TOP + 34, 16, C.sub);
    const full = list.length >= MAX_PRESETS;
    G.button(cv, Object.assign({}, m.theme, { sel: C.sel }), x0, TOP + 54, 0, 50, full ? 'Wszystkie ' + MAX_PRESETS + ' miejsca zajęte' : 'Zapisz wygląd "' + forName + '" jako zestaw',
        full ? null : a.presetSave, { primary: !full, key: 'presetSave' });
    if (!list.length) {
        text(cv, 'Nie ma jeszcze zestawów.', x0, TOP + 170, 22, C.text, 'left', 'bold');
        text(cv, 'Ustaw kolory na karcie Wygląd i zapisz je tutaj, by potem wrócić do nich jednym dotknięciem.', x0, TOP + 200, 17, C.sub);
        return;
    }
    const cols = 4, gw = 14, cw = (span - (cols - 1) * gw) / cols, ch = 160;
    list.forEach((p, i) => {
        const x = x0 + (i % cols) * (cw + gw), y = TOP + 124 + Math.floor(i / cols) * (ch + gw);
        cv.roundRect(x, y, cw, ch, 18, C.card);
        text(cv, p.name, x + 16, y + 32, 20, C.text, 'left', 'bold');
        // its colours: the look's, then the zones' and lights' own (up to 7), or the cycle's
        const lk = p.look, cs = lk.anim === 'cycle' && lk.colors.length >= 2 ? lk.colors
            : [lk.color || 'car'].concat(Object.keys(lk.zones).map((k) => lk.zones[k]), Object.keys(lk.lights || {}).map((k) => lk.lights[k])).slice(0, 7);
        cs.forEach((c, j) => { if (c === 'car') { cv.circle(x + 28 + j * 30, y + 62, 11, C.dim); cv.circle(x + 28 + j * 30, y + 62, 5, C.card); } else cv.circle(x + 28 + j * 30, y + 62, 11, shown(c)); });
        const own = Object.keys(lk.zones).length + Object.keys(lk.lights || {}).length;
        text(cv, ANIM_NAMES[lk.anim] + (own ? ', ' + own + (own === 1 ? ' własny kolor' : own <= 4 ? ' własne kolory' : ' własnych kolorów') : ''), x + 16, y + 98, 14, C.sub);
        chip(cv, x + 12, y + ch - 46, cw - 92, 36, 'Użyj', false, () => a.presetUse(i), 'presetUse:' + i);
        G.button(cv, Object.assign({}, m.theme, { sel: C.sel, crit: C.bad }), x + cw - 74, y + ch - 46, 62, 36, 'Usuń', () => a.presetDrop(i), { confirm: true, key: 'presetDrop:' + i });
    });
    text(cv, '"Użyj" wkłada zestaw do wyglądu "' + forName + '" (wybór na karcie Wygląd).', x0, H - 16, 15, C.dim);
}

/* ---------- Tryby jazdy ---------- */
function modesPage(cv, m) {
    const a = m.act, x0 = 580, right = W - M;
    toggle(cv, x0, TOP + 24, 'Kolory wg trybu jazdy', m.set.modesOn, a.modesOn, 'modesOn');
    text(cv, m.mode ? 'Teraz: ' + D.NAMES[m.mode] : 'Tryb jazdy: jeszcze nie odebrany', right, TOP + 50, 18, m.mode ? C.ok : C.sub, 'right', 'bold');
    const cols = 3, gw = 16, cw = (right - x0 - (cols - 1) * gw) / cols, ch = 150;
    m.modes.forEach((k, i) => {
        const x = x0 + (i % cols) * (cw + gw), y = TOP + 92 + Math.floor(i / cols) * (ch + gw);
        const lk = m.set.modes[k], use = lk || m.set.base, now = k === m.mode;
        cv.roundRect(x, y, cw, ch, 20, now ? alpha(C.ok, 0.12) : C.card);
        if (now) cv.strokeRoundRect(x, y, cw, ch, 20, 2, C.ok);
        // the colour as a glowing strip (Przenikanie: its colours flowing along it)
        const col = use.color ? shown(use.color) : '#4a5260';
        cv.roundRect(x + 20, y + 20, cw - 40, 14, 7, alpha(col, 0.3));
        if (use.anim === 'cycle' && use.colors.length >= 2) {
            const n = 32, sw = cw - 60;
            for (let j = 0; j < n; j++) {
                const v = S.lightAt({ kind: 'cycle', colors: use.colors, upper: use.colors[0], speed: 2 }, { y: 0 }, j / n * use.colors.length * 5000);
                cv.fillRect(x + 30 + j * sw / n, y + 23, Math.ceil(sw / n) + 1, 8, shown(v));
            }
        } else cv.roundRect(x + 30, y + 23, cw - 60, 8, 4, col);
        text(cv, D.NAMES[k], x + 20, y + 72, 24, C.text, 'left', 'bold');
        text(cv, lk ? ANIM_NAMES[lk.anim] + (Object.keys(lk.zones).length ? ', strefy: ' + Object.keys(lk.zones).length : '') : 'jak "Na co dzień"',
            x + 20, y + 100, 16, lk ? C.sub : C.dim);
        if (now) text(cv, 'TERAZ', x + cw - 20, y + 72, 14, C.ok, 'right', 'bold');
        chip(cv, x + 20, y + ch - 44, cw - 40, 34, 'Edytuj', false, () => a.editMode(k), 'card:' + k);
    });
    if (!m.set.modesOn) text(cv, 'Wyłączone: zawsze "Na co dzień".', x0, H - 14, 16, C.warn);
}

/* ---------- Profil ---------- */
function profilePage(cv, m) {
    const a = m.act, x0 = 580, right = W - M;
    const p = m.profile;
    cv.roundRect(x0, TOP + 20, right - x0, 110, 20, C.card);
    text(cv, 'Zalogowany profil BMW', x0 + 24, TOP + 52, 15, C.sub, 'left', 'bold');
    text(cv, p ? (p.name || 'profil ' + p.id) + (p.guest ? ' (Gość)' : '') : 'nie odebrano', x0 + 24, TOP + 96, 32, C.text, 'left', 'bold');
    text(cv, m.key === 'shared' ? 'używa wspólnych kolorów' : 'ma własne kolory', right - 24, TOP + 96, 18, m.key === 'shared' ? C.sub : C.ok, 'right', 'bold');
    toggle(cv, x0, TOP + 160, 'Osobne kolory dla każdego profilu', m.perProfile, a.perProfile, 'perProfile');
    text(cv, m.perProfile ? 'Każdy kierowca ma swoje kolory i tryby; profil Gość używa wspólnych.' : 'Wszyscy kierowcy mają te same kolory.', x0, TOP + 230, 17, C.sub);
    const list = m.names.filter((n) => n.key !== 'shared');
    text(cv, 'Profile z własnymi kolorami', x0, TOP + 276, 15, C.sub, 'left', 'bold');
    if (!list.length) text(cv, 'jeszcze żaden', x0, TOP + 306, 18, C.dim);
    list.slice(0, 6).forEach((n, i) => {
        const x = x0 + (i % 3) * 330, y = TOP + 290 + Math.floor(i / 3) * 56;
        cv.roundRect(x, y, 316, 46, 23, n.key === m.key ? alpha(C.sel, 0.2) : C.raised);
        cv.circle(x + 26, y + 23, 10, n.color ? shown(n.color) : C.dim);
        text(cv, n.name || n.key, x + 46, y + 30, 18, C.text, 'left', 'bold');
    });
    G.button(cv, Object.assign({}, m.theme, { sel: C.sel, crit: C.bad }), right - 330, H - 64, 330, 48,
        m.key === 'shared' ? 'Przywróć domyślne kolory' : 'Kolory jak wspólne', a.reset, { confirm: true, key: 'reset' });
}

function banner(cv, m) {
    if (!m.notice) return;
    const w = W - 2 * M;
    cv.roundRect(M, H - 58, w, 44, 14, alpha(m.notice.color === 'bad' ? C.bad : C.warn, 0.92));
    text(cv, m.notice.text, M + w / 2, H - 29, 18, '#000000', 'center', 'bold');
}

function draw(tab, cv, theme, m) {
    const t = Object.assign({}, theme, { bg: C.bg, sel: C.sel, selText: C.text, dim: C.sub });
    cv.fillRect(0, 0, W, H, C.bg);
    m.theme = t;
    side(cv, m);
    cv.fillRect(556, TOP + 16, 1, H - TOP - 32, C.line);
    if (tab === 1) presetsPage(cv, m);
    else if (tab === 2) modesPage(cv, m);
    else if (tab === 3) profilePage(cv, m);
    else looksPage(cv, m);
    banner(cv, m);
    G.frame(cv, t, TABS, tab, [m.badge]);
}

module.exports = { draw, TABS, SWATCHES, colorAt, hexOf, shown, C };
