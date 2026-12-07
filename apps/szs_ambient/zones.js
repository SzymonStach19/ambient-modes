'use strict';
/**
 * zones.js - the cabin's ambient lights grouped into zones a driver recognises, with Polish names. Pure.
 *
 * A light (lin.js place: { name, part, x, y, x2, y2 }) belongs to one zone, by its name:
 *   dash        Deska rozdzielcza   the dash lines and decor
 *   front       Drzwi przednie      the front doors' lines, decor, handles and pockets
 *   rear        Drzwi tylne         the rear doors'
 *   console     Konsola środkowa    the console lines and decor, trays, gear selector, cupholders
 *   footwell    Podłoga             the footwells
 *   roof        Dach                Sky Lounge / sunroof, light blades, B-pillars, seat backs and anything else
 *
 *   zoneOf(light) -> zone id        lightsIn(lights, zone) -> the lights of that zone
 */
const ZONES = ['dash', 'front', 'rear', 'console', 'footwell', 'roof'];
const ZONE_NAMES = { dash: 'Deska rozdzielcza', front: 'Drzwi przednie', rear: 'Drzwi tylne', console: 'Konsola środkowa',
    footwell: 'Podłoga', roof: 'Dach i reszta' };
const SHORT = { dash: 'Deska', front: 'Drzwi przód', rear: 'Drzwi tył', console: 'Konsola', footwell: 'Podłoga', roof: 'Dach' };

function zoneOf(light) {
    const n = String(light && light.name || '');
    if (/^Dash/i.test(n)) return 'dash';
    if (/front door/i.test(n)) return 'front';
    if (/rear door/i.test(n)) return 'rear';
    if (/Footwell/i.test(n)) return 'footwell';
    if (/Console|Centre stack|Gear selector|Cupholder/i.test(n)) return 'console';
    return 'roof';
}

const lightsIn = (lights, zone) => (lights || []).filter((l) => zoneOf(l) === zone);

/** A light's name in Polish, short enough for the screen: 'Drzwi przód, linia (kierowca)'. */
function lightName(light) {
    const n = String(light && light.name || '');
    const kinds = [[/backlit decor/i, 'dekor podświetlany'], [/\bline\b|\btop\b/i, 'linia'], [/decor|middle/i, 'dekor'], [/handle/i, 'klamka'],
        [/pocket|bottom/i, 'kieszeń'], [/tray/i, 'półka'], [/Gear selector/i, 'wybierak'], [/Cupholder/i, 'uchwyt na kubki'],
        [/Sunroof/i, 'dach panoramiczny'], [/Light blade/i, 'listwa bagażnika'], [/B-pillar/i, 'słupek B'], [/seat back/i, 'oparcie fotela']];
    const k = kinds.filter((x) => x[0].test(n))[0];
    const side = /Driver|left/i.test(n) ? 'kierowca' : /Passenger|right/i.test(n) ? 'pasażer' : /centre/i.test(n) ? 'środek' : '';
    const where = zoneOf(light) === 'roof' ? (k ? '' : 'Listwa ' + n.replace(/^Light /, '')) : SHORT[zoneOf(light)];
    const what = zoneOf(light) === 'footwell' ? (/rear/i.test(n) ? 'tył' : 'przód') : k ? k[1] : '';
    const s = [where, what].filter(Boolean).join(', ');
    return (s.charAt(0).toUpperCase() + s.slice(1)) + (side ? ' (' + side + ')' : '');
}

module.exports = { ZONES, ZONE_NAMES, SHORT, zoneOf, lightsIn, lightName };
