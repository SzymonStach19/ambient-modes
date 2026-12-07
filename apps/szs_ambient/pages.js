'use strict';
/**
 * pages.js - the centre screen (1600 x 520): on the left the cabin seen from above with every ambient light where it
 * sits, in the colour it gets, the zone being edited lit up and named; on the right the page of the tab.
 *
 *   Wygląd       which look is edited (Na co dzień or a driving mode), which zone (the whole car or one zone), the
 *                colour (12 swatches, BMW's own colour), hue and brightness steps, the animation (Stały, Oddech,
 *                Przenikanie: the cabin flows through the driver's own 2-5 colours in turn) and its speed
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
const { drawCar, drawGlow, carGeom } = require('./cartop');
const { ANIMS, ANIM_NAMES, SPEED_NAMES, MAX_COLORS, sceneOf } = require('./looks');

const TABS = ['Wygląd', 'Tryby jazdy', 'Profil'];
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
    if (look.anim === 'cycle' && look.colors && look.colors.length >= 2) {
        const sc = sceneOf(look, zoneOf).scene;
        return S.lightAt(sc, light, t || 0);
    }
    const z = look.zones && look.zones[zoneOf(light)];
    if (z === 'car') return 'car';
    if (z) return z;
    return look.color || 'car';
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
function stepper(cv, x, y, label, value, minus, plus, key, signs) {
    const g = signs || ['<', '>'];
    const h = 48, b = 56;
    text(cv, label, x, y - 8, 15, C.sub, 'left', 'bold');
    cv.roundRect(x, y, b, h, 14, C.raised); text(cv, g[0], x + b / 2, y + 33, 28, C.text, 'center', 'bold');
    if (cv.target) cv.target(x, y, b, h, minus, key + '-', 14);
    cv.roundRect(x + b + 6, y, 132, h, 14, C.card); text(cv, value, x + b + 6 + 66, y + 31, 19, C.text, 'center', 'bold');
    cv.roundRect(x + b + 144, y, b, h, 14, C.raised); text(cv, g[1], x + b + 144 + b / 2, y + 33, 28, C.text, 'center', 'bold');
    if (cv.target) cv.target(x + b + 144, y, b, h, plus, key + '+', 14);
    return 2 * b + 150;
}

/* ---------- the cabin from above, its lights, the zones ---------- */
const CAR = { x: 64, y: TOP + 14, w: 252, h: 444 };
const LEGEND = { x: 352, y: TOP + 40, w: 188 };
function cabin(cv, m) {
    const zone = m.cabinZone, look = m.cabinLook || m.look;
    const lights = m.lights || [];
    // the cabin's wash: the look's colour (the first of a cycle), none for the car's own
    const wash = look && (look.anim === 'cycle' && look.colors && look.colors.length >= 2 ? colorAt(look, { name: '', y: 0 }, Z.zoneOf, m.t) : look.color);
    // the car never changes: recorded once as a layer (the GPU renderer keeps it as a texture), a software canvas
    // (the PC preview) draws it
    const PAD = 8, local = { x: PAD, y: PAD, w: CAR.w, h: CAR.h };
    if (cv.recording) cv.blit(G.layer('szs_ambient_cabin', CAR.w + 2 * PAD, CAR.h + 2 * PAD, (r) => drawCar(r, local)), CAR.x - PAD, CAR.y - PAD);
    else drawCar(cv, CAR);
    const car = carGeom(CAR);
    drawGlow(cv, car, wash && wash !== 'car' ? wash : null);
    // the lights: lines for the strips, dots for the single ones; the edited zone glows, the rest are dimmer
    const order = lights.slice().sort((a, b) => (Z.zoneOf(a) === zone) - (Z.zoneOf(b) === zone));
    order.forEach((l) => {
        const lit = !zone || zone === 'all' || Z.zoneOf(l) === zone;
        const c = colorAt(look, l, Z.zoneOf, m.t);
        const col = c === 'car' ? '#59626f' : shown(c);
        const a = car.at(l.x, l.y), b = l.x2 != null ? car.at(l.x2, l.y2) : null;
        if (lit && c !== 'car') {
            if (b) { cv.line(a[0], a[1], b[0], b[1], 16, alpha(col, 0.16)); cv.line(a[0], a[1], b[0], b[1], 9, alpha(col, 0.3)); }
            else { cv.circle(a[0], a[1], 13, alpha(col, 0.16)); cv.circle(a[0], a[1], 8, alpha(col, 0.3)); }
        }
        const k = lit ? 1 : 0.28;
        if (b) cv.line(a[0], a[1], b[0], b[1], 4, alpha(col, k)); else cv.circle(a[0], a[1], 4.5, alpha(col, k));
        if (lit && c !== 'car') { if (b) cv.line(a[0], a[1], b[0], b[1], 1.5, alpha('#ffffff', 0.55)); else cv.circle(a[0], a[1], 1.8, alpha('#ffffff', 0.6)); }
        if (c === 'car' && lit) { if (b) cv.line(a[0], a[1], b[0], b[1], 1.5, C.text); else cv.circle(a[0], a[1], 2, C.text); }
    });
    // the zones beside the car: what each one is, its colour, how many lights; the chosen one lit (tap: choose it)
    const pick = m.cabinPick ? m.act.zone : null;
    text(cv, 'STREFY', LEGEND.x, LEGEND.y - 14, 13, C.sub, 'left', 'bold');
    ['all'].concat(Z.ZONES).forEach((z, i) => {
        const y = LEGEND.y + i * 50, on = (zone || 'all') === z;
        const n = z === 'all' ? lights.length : Z.lightsIn(lights, z).length;
        const cycling = look && look.anim === 'cycle' && look.colors && look.colors.length >= 2;
        const zc = cycling ? wash : z === 'all' ? (look && look.color ? look.color : 'car') : (look && look.zones[z]) || (look && look.color) || 'car';
        cv.roundRect(LEGEND.x, y, LEGEND.w, 42, 12, on ? alpha(C.sel, 0.2) : C.card);
        if (on) cv.strokeRoundRect(LEGEND.x, y, LEGEND.w, 42, 12, 1.5, C.sel);
        if (zc === 'car') { cv.circle(LEGEND.x + 20, y + 21, 8, C.dim); cv.circle(LEGEND.x + 20, y + 21, 4, C.card); } else cv.circle(LEGEND.x + 20, y + 21, 8, shown(zc));
        text(cv, z === 'all' ? 'Całe auto' : Z.ZONE_NAMES[z], LEGEND.x + 38, y + 20, 15, on ? C.text : n ? C.text : C.dim, 'left', 'bold');
        text(cv, n + (n === 1 ? ' listwa' : n >= 2 && n <= 4 ? ' listwy' : ' listew') + (z !== 'all' && look && look.zones[z] ? ' · własny kolor' : ''), LEGEND.x + 38, y + 36, 12, C.sub);
        if (pick && cv.target) cv.target(LEGEND.x, y, LEGEND.w, 42, () => pick(z), 'legend:' + z, 12);
    });
    if (m.lightsFrom === 'sample') text(cv, 'przykład: auto jeszcze nie podało listew', LEGEND.x, LEGEND.y + 7 * 50 + 8, 12, C.warn);
}

/* ---------- Wygląd ---------- */
function looksPage(cv, m) {
    const a = m.act, x0 = 580, right = W - M, span = right - x0;
    // 1. which look
    const keys = ['base'].concat(m.modes);
    const cw = Math.floor((span - (keys.length - 1) * 8) / keys.length);
    text(cv, 'Edytujesz', x0, TOP + 26, 15, C.sub, 'left', 'bold');
    keys.forEach((k, i) => {
        const lk = k === 'base' ? m.set.base : m.set.modes[k];
        const dot = lk ? (lk.color ? shown(lk.color) : 'car') : C.dim;
        chip(cv, x0 + i * (cw + 8), TOP + 36, cw, 44, k === 'base' ? 'Na co dzień' : D.NAMES[k].replace('Individual', 'Ind.'), m.edit === k,
            () => a.edit(k), 'edit:' + k, { dot, muted: k !== 'base' && !lk, badge: k === m.mode ? 'TERAZ' : null });
    });
    // a mode with no look of its own: one button gives it one
    if (m.edit !== 'base' && !m.set.modes[m.edit]) {
        text(cv, D.NAMES[m.edit] + ' ma teraz kolory "Na co dzień".', x0, TOP + 140, 22, C.text, 'left', 'bold');
        text(cv, 'Daj mu własny wygląd, a potem wybierz kolor, strefy i animację.', x0, TOP + 172, 18, C.sub);
        G.button(cv, Object.assign({}, m.theme, { sel: C.sel }), x0, TOP + 200, 0, 52, 'Własny wygląd dla ' + D.NAMES[m.edit], a.ownLook, { primary: true, key: 'own' });
        if (!m.set.modesOn) text(cv, 'Kolory wg trybu jazdy są wyłączone (zakładka Tryby jazdy).', x0, TOP + 300, 17, C.warn);
        return;
    }
    // 2. which zone
    const zones = ['all'].concat(Z.ZONES), zw = Math.floor((span - (zones.length - 1) * 8) / zones.length);
    text(cv, 'Strefa', x0, TOP + 106, 15, C.sub, 'left', 'bold');
    zones.forEach((z, i) => {
        const zc = z === 'all' ? null : m.look.zones[z];
        chip(cv, x0 + i * (zw + 8), TOP + 114, zw, 40, z === 'all' ? 'Całe auto' : Z.SHORT[z], m.zone === z, () => a.zone(z), 'zone:' + z,
            { dot: zc ? (zc === 'car' ? 'car' : shown(zc)) : null });
    });
    // 3. the colour: swatches and BMW's own (Przenikanie: a tap adds the colour to the cycle, a tap on one in it takes it out)
    const cycling = m.look.anim === 'cycle';
    const cur = m.picking;           // { rgb, bright } | 'car' | null: the colour of what is being edited
    const sz = 62, gap = Math.floor((span - 13 * sz) / 12), sy = TOP + 176;
    text(cv, cycling ? 'Kolory przenikania: dotknij, by dodać lub usunąć (2–' + MAX_COLORS + ', po kolei)' : 'Kolor', x0, sy - 8, 15, cycling ? C.warn : C.sub, 'left', 'bold');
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
    // 4. Przenikanie: the cycle as a strip of its colours; else hue and brightness and the colour itself
    const ry = TOP + 280;
    if (cycling) {
        const cs = m.look.colors, sw = right - x0 - 150;
        text(cv, 'Kolejność', x0, ry - 8, 15, C.sub, 'left', 'bold');
        if (cs.length < 2) {
            cv.roundRect(x0, ry, sw, 48, 14, C.raised);
            text(cv, cs.length ? 'Dodaj jeszcze co najmniej jeden kolor' : 'Wybierz co najmniej dwa kolory', x0 + sw / 2, ry + 31, 18, C.sub, 'center', 'bold');
        } else {
            // the colours flowing into each other, left to right and back to the first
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
        let x = x0;
        x += stepper(cv, x, ry, 'Odcień', c ? Math.round(m.hue) + '°' : '–', a.hueDown, a.hueUp, 'hue') + 24;
        x += stepper(cv, x, ry, 'Jasność', c ? c.bright + ' %' : '–', a.dimmer, a.brighter, 'bright', ['-', '+']) + 24;
        cv.roundRect(x, ry, right - x, 48, 14, c ? shown(c) : C.raised);
        text(cv, c ? hexOf(c.rgb).toUpperCase() : 'kolor auta', x + (right - x) / 2, ry + 31, 18, c && (c.rgb[0] + c.rgb[1] * 1.4 + c.rgb[2] * 0.5) > 380 ? '#000000' : '#ffffff', 'center', 'bold');
    }
    // 5. the animation (for the whole look) and its speed
    const ay = TOP + 368;
    text(cv, 'Animacja', x0, ay - 8, 15, C.sub, 'left', 'bold');
    const aw = 150;
    ANIMS.forEach((k, i) => chip(cv, x0 + i * (aw + 8), ay, aw, 44, ANIM_NAMES[k], m.look.anim === k, () => a.anim(k), 'anim:' + k));
    let ax = x0 + ANIMS.length * (aw + 8) + 16;
    if (m.look.anim !== 'solid') {
        text(cv, 'Tempo', ax, ay - 8, 15, C.sub, 'left', 'bold');
        [1, 2, 3].forEach((sp) => { chip(cv, ax, ay, 112, 44, SPEED_NAMES[sp], m.look.speed === sp, () => a.speed(sp), 'speed:' + sp); ax += 120; });
    } else if (m.zone !== 'all' && m.look.zones[m.zone]) {
        chip(cv, ax, ay, 200, 44, 'Jak całe auto', false, a.zoneReset, 'zoneReset');
    }
    if (m.edit !== 'base') chip(cv, right - 260, TOP + 6, 260, 26, 'Usuń własny wygląd trybu', false, a.dropLook, 'drop', { muted: true });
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
    cabin(cv, m);
    cv.fillRect(556, TOP + 16, 1, H - TOP - 32, C.line);
    if (tab === 1) modesPage(cv, m);
    else if (tab === 2) profilePage(cv, m);
    else looksPage(cv, m);
    banner(cv, m);
    G.frame(cv, t, TABS, tab, [m.badge]);
}

module.exports = { draw, TABS, SWATCHES, colorAt, hexOf, shown, C };
