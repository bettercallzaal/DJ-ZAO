// taste.mjs: what this DJ tends to take, by artist. Pure, no network and no files: see taste.test.mjs.
//
// A pick the DJ taps is the next song on air, so the agent learns from track.changed alone:
// its pick came on (taken) or another song did (passed). Passing counts for little, because the
// set may simply have moved on. The score only orders songs that mix about as well (pick.mjs),
// so it never puts a clashing song first. An artist nobody has picked yet scores 0, above one
// that keeps being passed over, so new artists still get heard.

export const TAKEN = 1;
export const PASSED = -0.25;
export const MAX = 3;          // no artist can run away with the set
export const MIN = -1;
const ARTISTS_MAX = 500;

export const artistKey = (a) => String(a ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
const songKey = (t) => `${artistKey(t?.title)}|${artistKey(t?.artist)}`;

// Is the song on air the one that was picked?
export const sameSong = (a, b) => !!artistKey(a?.title) && songKey(a) === songKey(b);

// A saved file, checked: anything odd is dropped rather than trusted.
export function readTaste(raw) {
    const out = new Map();
    for (const [k, v] of Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})) {
        const key = artistKey(k), score = Number(v?.score), taken = Number(v?.taken);
        if (!key || !Number.isFinite(score) || !Number.isInteger(taken) || taken < 0) continue;
        out.set(key, { score: Math.max(MIN, Math.min(MAX, score)), taken });
    }
    return out;
}

export const writeTaste = (taste) => Object.fromEntries([...taste].slice(-ARTISTS_MAX));

// One outcome. Returns a new Map; the one passed in is left alone.
export function learn(taste, artist, wasTaken) {
    const key = artistKey(artist);
    if (!key) return taste;
    const old = taste.get(key) || { score: 0, taken: 0 };
    const next = new Map(taste);
    next.delete(key);          // newest last, so the oldest fall off first
    next.set(key, {
        score: Math.max(MIN, Math.min(MAX, old.score + (wasTaken ? TAKEN : PASSED))),
        taken: old.taken + (wasTaken ? 1 : 0),
    });
    return next;
}

export const scoreOf = (taste, artist) => taste?.get(artistKey(artist))?.score ?? 0;
export const takenOf = (taste, artist) => taste?.get(artistKey(artist))?.taken ?? 0;
