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
    // POWER: the car's power now (the engine's kW from torque x revs + the e-motor's from the eDRIVE needle) as a share
    // of its most -> how far the lights go toward the power colour. X5 xDrive45e: 290 kW in all, the e-motor 83 kW.
    maxKw: 290,
    emotorKw: 83,                 // the eDRIVE needle at 100 %; the most while the engine is off (driving on electricity)
    // (car log 2026-12-11: brisk driving 30-130 kW, a kick-down 180-200 kW; at 0.4 / 0.85 the colour hardly came)
    powerFrom: 0.2,               // up to this share nothing (58 kW of 290, 17 of 83) ...
    powerFull: 0.7,               // ... from this share the power colour whole (203 kW of 290)
    // the accelerator pedal (%), the same on electricity and with the engine (the eDRIVE needle stayed under 10 %
    // driving on electricity, so the kW alone never showed it): the light follows whichever is further on
    pedalFrom: 50,                // up to this much pedal nothing ...
    pedalFull: 95,                // ... from this much the power colour whole (a kick-down)
    pedalScale: 0.025,            // % a bit (12 bit: 4000 = 100 %)
    powerUpMs: 900,               // the light follows a push this fast (time constant) ...
    powerDownMs: 2200,            // ... and settles back slower
    powerTickMs: 200,
    powerStaleMs: 3000,           // no needle this long: as 0
    powerLogMs: 10000,            // while the needle moves: its highest in this time, in the log
};
