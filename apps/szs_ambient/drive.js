'use strict';
/**
 * drive.js - the driving mode from FES statusFESVehicleDynamicSwitchHMI.actualValueModeDrivingExperience.
 * Pure, Node 8, never throws.
 *
 * The car sends the mode as a number or as its enum name (the software level decides which). Every value maps to one
 * of MODES, or to null for a value that is no driving mode (0, 22, 255, unknown): null leaves the light as it is,
 * it never switches to some other mode's colour. The plug-in hybrid's own modes (15-23, 28) have their own numbers:
 * PHEV Sport is not Sport Dynamic (1), PHEV Sport Individual is not 3, Hybrid and Electric are modes of their own.
 *
 *   number  name                                   mode
 *   1       SPORT_DYNAMIC                          sport
 *   2       SPORT_EXPERT                           sportplus
 *   3       SPORT_INDIVIDUAL                       sportind
 *   4-6     COMFORT, COMFORT_PLUS, ..._INDIVIDUAL  comfort
 *   7-9     ECO_PRO_EFFICIENT, ECO_PRO_PLUS, ...   eco
 *   10      ADAPTIVE                               adaptive
 *   15      PHEV_SPORT_STANDARD                    sport
 *   16      PHEV_SPORT_INDIVIDUAL                  sportind
 *   17-19   PHEV_HYBRID_STANDARD / _ECO / _COMFORT hybrid
 *   20-21   PHEV_ELECTRIC_STANDARD / _INDIVIDUAL   electric
 *   23      PHEV_SPORT_PLUS                        sportplus
 *   28      BOOST (XtraBoost)                      sportplus
 *
 *   modeOf(raw) -> { mode, phev } | null      raw: the struct, the field, a number or a numeric string, or a name
 */
const MODES = ['sportplus', 'sport', 'sportind', 'hybrid', 'electric', 'comfort', 'eco', 'adaptive'];
const NAMES = { sportplus: 'Sport+', sport: 'Sport', sportind: 'Sport Individual', hybrid: 'Hybrid', electric: 'Electric',
    comfort: 'Comfort', eco: 'Eco Pro', adaptive: 'Adaptive' };
/** The modes of each kind of car, in the order the GUI lists them. */
const KIND_MODES = { phev: ['sportplus', 'sport', 'sportind', 'hybrid', 'electric', 'adaptive'],
    ice: ['sportplus', 'sport', 'sportind', 'comfort', 'eco', 'adaptive'] };

const BY_NUMBER = { 1: 'sport', 2: 'sportplus', 3: 'sportind', 4: 'comfort', 5: 'comfort', 6: 'comfort', 7: 'eco', 8: 'eco', 9: 'eco',
    10: 'adaptive', 15: 'sport', 16: 'sportind', 17: 'hybrid', 18: 'hybrid', 19: 'hybrid', 20: 'electric', 21: 'electric',
    23: 'sportplus', 28: 'sportplus' };
const PHEV_NUMBERS = [15, 16, 17, 18, 19, 20, 21, 23, 28];

/* A name, most specific first: SPORT_INDIVIDUAL must not be read as SPORT, PHEV_SPORT_PLUS not as PHEV_SPORT. */
const BY_NAME = [
    [/^(SPORT_EXPERT|PHEV_SPORT_PLUS|BOOST|XTRA_?BOOST|SPORT_PLUS)/, 'sportplus'],
    [/^(PHEV_)?SPORT_INDIVIDUAL/, 'sportind'],
    [/^(PHEV_SPORT|SPORT)/, 'sport'],
    [/^ADAPTIV/, 'adaptive'],
    [/^PHEV_HYBRID/, 'hybrid'],
    [/^PHEV_ELE[CK]TRI/, 'electric'],
    [/^ECO/, 'eco'],
    [/^COMFORT/, 'comfort'],
];

function fieldOf(raw) {
    if (raw && typeof raw === 'object') return raw.actualValueModeDrivingExperience;
    return raw;
}

function modeOf(input) {
    try {
        const raw = fieldOf(input);
        if (raw === undefined || raw === null || raw === '') return null;
        const s = String(raw).trim();
        if (/^\d+$/.test(s)) {
            const n = Number(s), mode = BY_NUMBER[n];
            return mode ? { mode, phev: PHEV_NUMBERS.indexOf(n) >= 0 } : null;
        }
        const w = s.toUpperCase().replace(/^.*::/, '');
        for (let i = 0; i < BY_NAME.length; i++) {
            if (BY_NAME[i][0].test(w)) return { mode: BY_NAME[i][1], phev: /^(PHEV_|BOOST|XTRA)/.test(w) };
        }
        return null;
    } catch (e) { return null; }
}

module.exports = { MODES, NAMES, KIND_MODES, modeOf, BY_NUMBER };
