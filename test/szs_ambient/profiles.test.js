'use strict';
const assert = require('assert');
const { createProfile, profileOf, guestOf } = require('../../apps/szs_ambient/profiles');

module.exports = [
    ['the signed-in profile from SessionManager, a change only when it is another one', () => {
        const p = createProfile();
        assert.strictEqual(p.current(), null);
        assert.ok(p.seen({ currentUserAccountReference: 'acc-1' }));
        assert.ok(!p.seen('acc-1'));
        assert.ok(p.seen('acc-2'));
        assert.strictEqual(p.current().id, 'acc-2');
        assert.ok(!p.seen(''));
        assert.ok(!p.seen({ currentUserAccountReference: '../x' }));
        assert.strictEqual(profileOf(42), null);
    }],
    ['the profile\'s first name wins over its surname, a guest is told by type or name', () => {
        const p = createProfile();
        p.seen('acc-1');
        assert.ok(p.named('acc-1', 'name', 'Stach'));
        assert.strictEqual(p.current().name, 'Stach');
        assert.ok(p.named('acc-1', 'firstName', { firstName: 'Szymon' }));
        assert.strictEqual(p.current().name, 'Szymon');
        assert.ok(!p.named('acc-1', 'name', 'Stach'));
        assert.ok(!p.current().guest);
        assert.ok(p.typed('acc-1', 'USER_TYPE_GUEST'));
        assert.ok(p.current().guest);
        assert.ok(guestOf(null, 'Gość'));
        assert.ok(!guestOf('DRIVER', 'Ania'));
    }],
];
