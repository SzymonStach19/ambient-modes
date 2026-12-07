'use strict';
/**
 * others.js - another ambient app writing the same light modules. IterioDev's Ambient Light works through his
 * Comfort tool, which writes the body controller's light modules every couple of minutes while its own ambient
 * colour or its drive-mode colours are on. Two apps writing the same lights make the colours jump between them,
 * so while it does, this app writes nothing and the screen says why. (How to tell, from ambient_config/others.js of
 * github.com/cauliflowermossgrape/idrive7-apps, MIT: its control socket exists while it runs, its data.json says
 * whether its ambient is on. Only the file is read; its socket is never connected to.)
 *
 *   othersWrite(fsLike) -> true (it writes the lights, or its settings cannot be read) | false
 */
const realFs = require('fs');

const SOCK = process.env.SZS_AMBIENT_COMFORT || '/run/iteriodev-comfort/ctl.sock';
const DATA = process.env.SZS_AMBIENT_COMFORT_DATA || '/var/opt/iteriodev-comfort/data.json';

function othersWrite(fsLike) {
    const f = fsLike || realFs;
    let running = false;
    try { running = f.statSync(SOCK).isSocket(); } catch (e) { return false; }
    if (!running) return false;
    try {
        const a = JSON.parse(f.readFileSync(DATA, 'utf8')).ambient;
        if (!a || typeof a !== 'object') return false;
        return a.on === true || !!(a.modes && a.modes.on === true);
    } catch (e) { return e.code !== 'ENOENT'; }
}

module.exports = { othersWrite, SOCK, DATA };
