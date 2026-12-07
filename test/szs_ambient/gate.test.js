'use strict';
const assert = require('assert');
const { gate, allowed } = require('../../apps/szs_ambient/gate');
const { writeFrame, releaseFrame, BUSES } = require('../../apps/szs_ambient/lin');

function fakeDiag() {
    const sent = [];
    return { sent, available: true, error: null,
        physical(t, sid, data) { sent.push([t, sid].concat(data)); return Promise.resolve([sid + 0x40].concat(data.slice(0, 2))); },
        functional(sid, data) { sent.push(['all', sid].concat(data)); return Promise.resolve(new Map()); } };
}

module.exports = [
    ['the light reads and colour writes go through', async () => {
        const d = fakeDiag(), g = gate(d);
        await g.physical(0x40, 0x22, BUSES[0].read.slice());
        await g.physical(0x40, 0x22, BUSES[1].read.slice());
        await g.physical(0x40, 0x22, [0xf1, 0x50]);
        await g.physical(0x10, 0x22, [0xf1, 0x86]);
        await g.physical(0x40, 0x2e, writeFrame(0, 3, [255, 0, 0], 80, 60));
        await g.physical(0x40, 0x2e, releaseFrame(1, 0));
        await g.functional(0x22, [0xf1, 0x50]);
        assert.strictEqual(d.sent.length, 7);
        assert.strictEqual(g.blocked, 0);
    }],
    ['everything else is refused before the transport', async () => {
        const d = fakeDiag(), g = gate(d);
        const bad = [
            [0x40, 0x10, [0x03]], [0x40, 0x11, [0x01]], [0x40, 0x27, [0x01]], [0x40, 0x31, [0x01, 0xff, 0x00]], [0x40, 0x14, [0xff, 0xff, 0xff]],
            [0x40, 0x2e, [0xf1, 0x90, 1, 2, 3, 4, 5, 6, 7]],         // another DID
            [0x40, 0x2e, [0xda, 0x5e, 1, 1]],                        // a light write of the wrong length
            [0x40, 0x22, [0x40, 0x00]], [0xdf, 0x22, [0xf1, 0x50]], [0x40, 0x2f, [0xda, 0x5e, 3]],
        ];
        for (const b of bad) {
            let threw = false;
            try { await g.physical(b[0], b[1], b[2]); } catch (e) { threw = true; }
            assert.ok(threw, JSON.stringify(b));
        }
        let threw = false;
        try { await g.functional(0x14, [0xff, 0xff, 0xff]); } catch (e) { threw = true; }
        assert.ok(threw);
        assert.strictEqual(d.sent.length, 0);
        assert.strictEqual(g.blocked, bad.length + 1);
        assert.ok(!allowed(0x40, 0x2e, [0xda, 0x5e, 1, 1, 100, 255, 0, 0, 300]));
    }],
];
