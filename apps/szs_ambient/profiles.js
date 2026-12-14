'use strict';
/**
 * profiles.js - the BMW driver profile signed in on the head unit, as eco-quest reads it:
 * personalization.SessionManager.currentUserAccountReference (and its currentUserOnChange event) says which profile,
 * personalization.UserAccount (instance: that reference) its name / firstName and type (GUEST).
 * Pure: values in, state out. Node 8, never throws.
 *
 *   const p = createProfile()
 *   p.seen(v) -> true when the signed-in profile changed     p.named(id, which, v) / p.typed(id, v) -> true on a change
 *   p.current() -> { id, name, guest } | null
 */
const ID = /^[A-Za-z0-9][A-Za-z0-9._:@+={}-]{0,127}$/;

/** The profile id a SessionManager value carries (the string itself or its currentUserAccountReference), or null. */
function profileOf(v) {
    const id = v && typeof v === 'object' ? v.currentUserAccountReference : v;
    return typeof id === 'string' && ID.test(id) ? id : null;
}

/** A profile's name from a UserAccount value: the string, or the record's name / firstName / first string. */
function nameOf(v) {
    if (typeof v === 'string') return v.trim() || null;
    if (!v || typeof v !== 'object') return null;
    const keys = ['name', 'firstName', 'value'].concat(Object.keys(v));
    for (let i = 0; i < keys.length; i++) { const x = v[keys[i]]; if (typeof x === 'string' && x.trim()) return x.trim(); }
    return null;
}

/** A Guest profile from UserAccount's type or name (BMW: GUEST / Gast; shown as Gość / Guest / Gast). */
function guestOf(type, name) {
    const t = typeof type === 'string' ? type : type && typeof type === 'object' ? JSON.stringify(type) : '';
    return /GUEST|GAST/i.test(t) || /^(gość|gosc|guest|gast)$/i.test(String(name || '').trim());
}

function createProfile() {
    let cur = null;
    const info = {};                  // id -> { first, last, type }
    const of = (id) => info[id] || (info[id] = { first: null, last: null, type: null });
    const view = (id) => {
        const i = of(id), name = i.first || i.last;
        // (BMW's guest is '...UserAccountManager.guest': known before its name has come)
        return { id, name, guest: /\.guest$/i.test(id) || guestOf(i.type, name) };
    };
    return {
        seen(v) {
            const id = profileOf(v);
            if (!id || id === cur) return false;
            cur = id; return true;
        },
        named(id, which, v) {
            const n = nameOf(v);
            if (!id || !n) return false;
            const i = of(id), before = JSON.stringify(view(id));
            if (which === 'firstName') i.first = n; else i.last = n;
            return JSON.stringify(view(id)) !== before;
        },
        typed(id, v) {
            if (!id) return false;
            const before = view(id).guest;
            of(id).type = v;
            return view(id).guest !== before;
        },
        current() { return cur ? view(cur) : null; },
    };
}

module.exports = { createProfile, profileOf, nameOf, guestOf };
