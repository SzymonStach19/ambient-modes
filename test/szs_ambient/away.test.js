'use strict';
const assert = require('assert');
const { createAway, stateOf, powerOn } = require('../../apps/szs_ambient/away');

module.exports = [
    ['the car\'s state: by name, number, or the partial networks', () => {
        assert.strictEqual(stateOf({ statusConditionVehicle: 'PARKEN_BN_IO' }), 2);
        assert.strictEqual(stateOf({ statusConditionVehicle: 10 }), 10);
        assert.strictEqual(stateOf({ controlBasePartialNetworks: 'KEINE_KOMMUNIKATION' }), 1);
        assert.strictEqual(stateOf({ controlBasePartialNetworks: 'KOM_WOHNEN' }), 5);
        assert.strictEqual(stateOf({}), undefined);
        assert.strictEqual(powerOn({ powerStateDetailed: 'FULL_ON_USER_ON' }), true);
        assert.strictEqual(powerOn(9), false);
        assert.strictEqual(powerOn(255), undefined);
    }],
    ['locked and left is away, someone in the car or driving is not', () => {
        const a = createAway({ idleMs: 1000, now: () => 0 });
        assert.ok(!a.away());
        assert.ok(a.condition({ statusConditionVehicle: 'PARKEN_BN_NIO' }));
        assert.ok(a.away()); assert.strictEqual(a.why(), 'parked');
        assert.ok(a.condition({ statusConditionVehicle: 'WOHNEN' }));
        assert.ok(!a.away());
        assert.ok(!a.condition({ statusConditionVehicle: 'FAHREN' }));    // still in use: no change
    }],
    ['the head unit going to sleep with the ignition off is away; with the ignition on it is not', () => {
        const a = createAway({ now: () => 0 });
        a.condition({ statusConditionVehicle: 5 });
        assert.ok(a.power('SLEEPDELAY_MODE_USER_OFF'));
        assert.strictEqual(a.why(), 'head unit off');
        a.condition({ statusConditionVehicle: 10 });
        assert.ok(!a.away());
    }],
    ['a car that never says its state: not driven nor used for idleMs is away, driving is back', () => {
        let t = 0;
        const a = createAway({ idleMs: 1000, now: () => t });
        t = 900; assert.ok(!a.tick());
        t = 1100; assert.ok(a.tick()); assert.strictEqual(a.why(), 'idle');
        assert.ok(a.active()); assert.ok(!a.away());
        // once the car has said its state, the idle rule no longer applies
        a.condition({ statusConditionVehicle: 5 });
        t = 9999; assert.ok(!a.tick()); assert.ok(!a.away());
    }],
];
