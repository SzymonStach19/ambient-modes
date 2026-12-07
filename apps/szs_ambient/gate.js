'use strict';
/**
 * gate.js - the diagnostic link (kit/diag.js) narrowed to the ambient light and nothing else. lights.js gets this,
 * never the Diag itself, so whatever happens in the app, only these requests can leave the head unit:
 *
 *   physical 22 DA 5F / 22 E3 D1     read the ambient light modules of LIN bus 1 / 2
 *   physical 22 F1 50 / 22 F1 86     a unit's index / its session (which body module, is it there)
 *   physical 2E DA 5E <7 bytes>      one light module's colour on LIN bus 1 (NAD, on, brightness, R, G, B, seconds)
 *   physical 2E E3 D1 <7 bytes>      the same on LIN bus 2
 *   functional 22 F1 50              which units answer (finding the body module on a car where 0x40 is silent)
 *
 * Anything else is refused before it reaches the transport (an Error, counted in .blocked): no sessions, resets,
 * security access, routines, codings, other writes. A colour write holds at most 254 s and the body module then
 * goes back to the car's own colour by itself, so a crashed app cannot leave the cabin in a wrong colour for long.
 *
 *   const g = gate(diag)     g.physical(...) / g.functional(...) as Diag's     g.blocked
 */
const READS = [[0xda, 0x5f], [0xe3, 0xd1], [0xf1, 0x50], [0xf1, 0x86]];
const WRITES = [[0xda, 0x5e], [0xe3, 0xd1]];
const WRITE_LEN = 2 + 7;

const did = (d, list) => Array.isArray(d) && list.some((x) => d[0] === x[0] && d[1] === x[1]);

/** Whether a physical request is one the gate lets through. */
function allowed(target, sid, data) {
    if (typeof target !== 'number' || target < 0 || target >= 0xdf) return false;      // never functional through physical()
    if (sid === 0x22) return Array.isArray(data) && data.length === 2 && did(data, READS);
    if (sid === 0x2e) return Array.isArray(data) && data.length === WRITE_LEN && did(data, WRITES) && data.slice(2).every((b) => b >= 0 && b <= 0xff);
    return false;
}

function gate(diag) {
    const g = {
        blocked: 0,
        get available() { return diag.available; },
        get error() { return diag.error; },
        physical(target, sid, data, timeoutMs, accept, opts) {
            if (!allowed(target, sid, data)) {
                g.blocked++;
                return Promise.reject(new Error('gate: request refused (' + sid.toString(16) + ' ' + (data || []).slice(0, 2).map((b) => b.toString(16)).join(' ') + ')'));
            }
            return diag.physical(target, sid, data, timeoutMs, accept, opts);
        },
        functional(sid, data, opts) {
            if (!(sid === 0x22 && Array.isArray(data) && data.length === 2 && data[0] === 0xf1 && data[1] === 0x50)) {
                g.blocked++;
                return Promise.reject(new Error('gate: functional request refused'));
            }
            return diag.functional(sid, data, opts);
        },
    };
    return g;
}

module.exports = { gate, allowed };
