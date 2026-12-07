'use strict';
/** Ambient (szs_ambient) - the numbers. Node 8. */
module.exports = {
    phevByDefault: true,          // list the plug-in hybrid's modes (Hybrid, Electric) before the car has sent one (X5 45e)
    blendOnChange: true,          // a new look (mode, profile) blends from the old one in 1.5 s (scenes.js ONCE.blend)
    startBright: 80,              // a colour picked where there was the car's own: this brightness (%)
    findAfterMs: 4000,            // the light modules read this long after the start
    findAgainMs: 60000,           // none answered: read again this often ...
    findTries: 10,                // ... this many times
    readFailsForBlind: 2,         // starts in a row whose light reads hung: the write test first (lights.js writeFirst)
    othersCheckMs: 10000,         // IterioDev's Comfort tool looked for this often
    previewMs: 250,               // Przenikanie moving on the cabin picture: a frame this often (screen open only)
    idleMs: 15 * 60000,           // a car that never says its state: not driven nor the app used this long = parked and left
    statusLogMs: 5 * 60000,       // a status line in the log
};
