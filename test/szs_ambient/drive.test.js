'use strict';
const assert = require('assert');
const D = require('../../apps/szs_ambient/drive');

const NUMBERS = { 1: 'sport', 2: 'sportplus', 3: 'sportind', 4: 'comfort', 5: 'comfort', 6: 'comfort', 7: 'eco', 8: 'eco', 9: 'eco',
    10: 'adaptive', 15: 'sport', 16: 'sportind', 17: 'hybrid', 18: 'hybrid', 19: 'hybrid', 20: 'electric', 21: 'electric',
    23: 'sportplus', 28: 'sportplus' };
const NAMES = {
    SPORT_DYNAMIC: 'sport', SPORT_EXPERT: 'sportplus', SPORT_INDIVIDUAL: 'sportind', COMFORT: 'comfort', COMFORT_PLUS: 'comfort',
    COMFORT_INDIVIDUAL: 'comfort', ECO_PRO_EFFICIENT: 'eco', ECO_PRO_PLUS: 'eco', ECO_PRO_INDIVIDUAL: 'eco', ADAPTIVE: 'adaptive',
    PHEV_SPORT_STANDARD: 'sport', PHEV_SPORT_INDIVIDUAL: 'sportind', PHEV_SPORT_PLUS: 'sportplus', BOOST: 'sportplus',
    PHEV_HYBRID_STANDARD: 'hybrid', PHEV_HYBRID_ECO: 'hybrid', PHEV_HYBRID_COMFORT: 'hybrid',
    PHEV_ELECTRIC_STANDARD: 'electric', PHEV_ELECTRIC_INDIVIDUAL: 'electric',
};

module.exports = [
    ['every number maps to its mode', () => {
        Object.keys(NUMBERS).forEach((n) => assert.strictEqual(D.modeOf(Number(n)).mode, NUMBERS[n], 'number ' + n));
    }],
    ['numbers as strings and inside the struct', () => {
        assert.strictEqual(D.modeOf('23').mode, 'sportplus');
        assert.strictEqual(D.modeOf({ actualValueModeDrivingExperience: 17 }).mode, 'hybrid');
        assert.strictEqual(D.modeOf({ actualValueModeDrivingExperience: 'PHEV_ELECTRIC_STANDARD' }).mode, 'electric');
    }],
    ['every name maps to its mode, specific names before general ones', () => {
        Object.keys(NAMES).forEach((n) => assert.strictEqual(D.modeOf(n).mode, NAMES[n], n));
        assert.strictEqual(D.modeOf('sport_individual').mode, 'sportind');
        assert.strictEqual(D.modeOf('SPORT_EXPERT_PLUS').mode, 'sportplus');
    }],
    ['PHEV modes are not the petrol car\'s numbers (the old drift)', () => {
        // 15 is PHEV Sport, not Sport Individual or Comfort; 16 is Sport Individual, 17-19 Hybrid, 20-21 Electric
        assert.strictEqual(D.modeOf(15).mode, 'sport');
        assert.strictEqual(D.modeOf(16).mode, 'sportind');
        assert.notStrictEqual(D.modeOf(17).mode, 'comfort');
        assert.notStrictEqual(D.modeOf(20).mode, 'eco');
        assert.strictEqual(D.modeOf(28).mode, 'sportplus');
    }],
    ['the plug-in hybrid is told from its modes', () => {
        [15, 16, 17, 18, 19, 20, 21, 23, 28].forEach((n) => assert.ok(D.modeOf(n).phev, String(n)));
        [1, 2, 3, 4, 7, 10].forEach((n) => assert.ok(!D.modeOf(n).phev, String(n)));
        assert.ok(D.modeOf('PHEV_HYBRID_ECO').phev);
        assert.ok(!D.modeOf('COMFORT').phev);
    }],
    ['values that are no driving mode give null (the light stays as it is)', () => {
        [0, 11, 22, 24, 255, -1, 'UNKNOWN', 'SIGNAL_UNBEFUELLT', '', null, undefined, {}, [], NaN].forEach((v) => assert.strictEqual(D.modeOf(v), null, JSON.stringify(v)));
    }],
    ['every mode has a Polish-screen name and each kind lists its modes', () => {
        D.MODES.forEach((m) => assert.ok(D.NAMES[m], m));
        assert.deepStrictEqual(D.KIND_MODES.phev, ['sportplus', 'sport', 'sportind', 'hybrid', 'electric', 'adaptive']);
        Object.keys(NUMBERS).forEach((n) => assert.ok(D.MODES.indexOf(NUMBERS[n]) >= 0));
    }],
];
