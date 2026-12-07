'use strict';
const assert = require('assert');
const fs = require('fs'), path = require('path');

const APPS = path.join(__dirname, '..', '..', 'apps');
const MAX_ROWS = 20;     // a longer list in BMW's menu made the iDrive knob stop (73 rows did)

const rowsOf = (s) => (s.type === 'choice' ? (s.options || []).length : s.type === 'number' ? (s.steps || []).length : 0);

module.exports = [
    ['every number / choice setting of every app has at most 20 rows', () => {
        fs.readdirSync(APPS).filter((d) => fs.existsSync(path.join(APPS, d, 'app.json'))).forEach((d) => {
            const spec = JSON.parse(fs.readFileSync(path.join(APPS, d, 'app.json'), 'utf8'));
            (spec.settings || []).forEach((s) => assert.ok(rowsOf(s) <= MAX_ROWS, d + ': ' + s.key + ' has ' + rowsOf(s) + ' rows'));
        });
    }],
    ['szs_ambient: the settings, the signals it needs, autostart', () => {
        const spec = JSON.parse(fs.readFileSync(path.join(APPS, 'szs_ambient', 'app.json'), 'utf8'));
        assert.deepStrictEqual(spec.settings.map((s) => s.key), ['active', 'perProfile']);
        assert.ok(spec.signals['de.bmw.infotainment.drivingexcitement.FES'].statusFESVehicleDynamicSwitchHMI);
        assert.ok(spec.signals['com.harman.infotainment.systemfunctions.tasu.tasu.InternalTasu']);
        assert.strictEqual(spec.mguAppStartType, 'autostart');
    }],
    ['szs_ambient: the app\'s own files use nothing newer than Node 8', () => {
        const dir = path.join(APPS, 'szs_ambient');
        fs.readdirSync(dir).filter((f) => /\.js$/.test(f)).forEach((f) => {
            const src = fs.readFileSync(path.join(dir, f), 'utf8');
            [/\?\./, /\?\?/, /\.flat\(/, /\.flatMap\(/, /Object\.fromEntries/, /catch\s*\{/, /\.at\(-/, /\.padEnd\(.*\)\s*\?\?/].forEach((re) => {
                assert.ok(!re.test(src.replace(/\/\/.*$/gm, '').replace(/'[^'\n]*'/g, "''")), f + ': ' + re);
            });
        });
    }],
];
