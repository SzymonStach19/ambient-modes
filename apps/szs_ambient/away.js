'use strict';
/**
 * away.js - whether the car is parked and left, so the light goes back to the car and nothing is written (the body
 * module can sleep). Pure, Node 8, never throws. The rules and numbers follow kit/runtime/condition.js and the
 * away handling of ambient_config (github.com/cauliflowermossgrape/idrive7-apps, MIT):
 *
 *   VehicleCondition (either copy: VehicleCondition / vehicleConditionNoCrc) statusConditionVehicle
 *     1-3 parked (locked and left, nobody in it), 5 someone in the car, 7 ignition on, 8 starting, 10 driving,
 *     12 switching off; without the state, the partial networks it keeps awake, numbered the same
 *     (KOM_PARKEN... = 1-3, KEINE_KOMMUNIKATION = parked)
 *   Lifecycle (Front) powerStateDetailed: the head unit in use (screen on for someone) or off / going to sleep
 *
 *   away = parked (1-3), or the head unit off with the ignition off (state below 7)
 *   a car that never says its state: not driven (speed) and the app not touched for idleMs = away
 *
 *   const a = createAway({ idleMs, now })
 *   a.condition(v) / a.power(v) / a.active() -> true when away() changed     a.tick() -> the same (the idle fallback)
 *   a.away() -> bool     a.why() -> 'parked' | 'head unit off' | 'idle' | null
 */
const CONDITIONS = { PARKEN_BN_NIO: 1, PARKEN_BN_IO: 2, STANDFUNKTIONEN_KUNDE_NICHT_IM_FZG: 3, WOHNEN: 5,
    PRUEFEN_ANALYSE_DIAGNOSE: 7, FAHRBEREITSCHAFT_HERSTELLEN: 8, FAHREN: 10, FAHRBEREITSCHAFT_BEENDEN: 12 };
const POWER = { SLEEP_MODE_ALL_OFF: 0, POWERDOWN_MODE_USER_OFF: 7, FLASH_MODE_USER_OFF: 8, SLEEPDELAY_MODE_USER_OFF: 9,
    RESET_MODE_USER_OFF: 15, SHUTDOWN_MODE_USER_OFF: 34, TEMPSHUTDOWN_USER_OFF: 47, COMMUNICATION_MODE_USER_OFF: 50,
    ICONIC_EXPERIENCE_MODE: 60, FETRAWE_USER_OFF: 70, FOND_LOCK: 80, WELCOME_SCREEN: 90, GOODBYE_SCREEN: 92,
    FULL_ON_USER_ON: 99, ENTERTAINMENT_MODE_USER_ON: 100 };
const POWER_ON = [60, 80, 90, 92, 99, 100];

const conditionOf = (x) => { const n = typeof x === 'number' ? x : CONDITIONS[x]; return n >= 1 && n <= 12 ? n : undefined; };
/** A VehicleCondition value -> 1..12 or undefined. */
function stateOf(v) {
    const n = conditionOf(v && v.statusConditionVehicle);
    if (n !== undefined) return n;
    const p = v && v.controlBasePartialNetworks;
    if (p === 0 || p === 'KEINE_KOMMUNIKATION') return 1;
    return conditionOf(typeof p === 'string' ? p.replace(/^KOM_/, '') : p);
}
/** A powerStateDetailed value -> true (in use), false (off / going to sleep), undefined (invalid). */
function powerOn(v) {
    const x = v && typeof v === 'object' ? (v.powerStateDetailed !== undefined ? v.powerStateDetailed : v.value) : v;
    const n = typeof x === 'number' ? x : POWER[x];
    if (typeof n !== 'number' || n === 255) return undefined;
    if (POWER_ON.indexOf(n) >= 0) return true;
    return Object.keys(POWER).some((k) => POWER[k] === n) ? false : undefined;
}

function createAway(o) {
    const idleMs = (o && o.idleMs) || 15 * 60000, now = (o && o.now) || Date.now;
    let state, seen = false, headOff = false, idle = false, activeAt = now(), was = false;
    const calc = () => {
        if (state !== undefined && state <= 3) return 'parked';
        if (headOff && !(state >= 7)) return 'head unit off';
        if (!seen && idle) return 'idle';
        return null;
    };
    const changed = () => { const a = !!calc(); if (a === was) return false; was = a; return true; };
    return {
        condition(v) { try { const n = stateOf(v); if (n === undefined) return false; seen = true; state = n; return changed(); } catch (e) { return false; } },
        power(v) { try { const on = powerOn(v); if (on === undefined) return false; headOff = !on; return changed(); } catch (e) { return false; } },
        active() { activeAt = now(); idle = false; return changed(); },
        tick() { if (!seen && !idle && now() - activeAt > idleMs) idle = true; return changed(); },
        away: () => !!calc(),
        why: calc,
        state: () => state,
    };
}

module.exports = { createAway, stateOf, powerOn };
