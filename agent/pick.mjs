// pick.mjs: how the DJ ZAO agent chooses the next song. Pure, no network: see pick.test.mjs.
//
// The desk sends the songs left in the running DJ ZAO set ({ id, title, artist, bpm, key },
// AgentPick.pickList) and, while ON AIR, a track.changed event for the song the room hears.
// The rules rank every song against the one on air: a key that mixes (Camelot: same, one step
// round the wheel, or the relative major or minor) and the closest tempo. A free OpenRouter
// model may then choose among the rules' top 3 and write the reason; whatever it says is
// checked here, and the rules' first choice stands whenever the model's answer is unusable.

import { scoreOf, takenOf } from './taste.mjs';

export const WHY_MAX = 140;   // the desk cuts a reason to this (AgentPick.WHY_MAX)
export const TOP_N = 3;
export const TEMPO_STEP = 3;   // BPM: songs in the same step mix about as well, so taste may order them

const CAMELOT = {
    abm: '1A', 'g#m': '1A', b: '1B', ebm: '2A', 'd#m': '2A', 'f#': '2B', gb: '2B',
    bbm: '3A', 'a#m': '3A', db: '3B', 'c#': '3B', fm: '4A', ab: '4B', 'g#': '4B',
    cm: '5A', eb: '5B', 'd#': '5B', gm: '6A', bb: '6B', 'a#': '6B', dm: '7A', f: '7B',
    am: '8A', c: '8B', em: '9A', g: '9B', bm: '10A', d: '10B',
    'f#m': '11A', gbm: '11A', a: '11B', dbm: '12A', 'c#m': '12A', e: '12B',
};

// "8A", "Am", "A minor", "C major" all become a Camelot code, or null.
export function camelot(key) {
    const k = String(key ?? '').trim();
    if (!k) return null;
    const code = k.toUpperCase().match(/^(1[0-2]|[1-9])([AB])$/);
    if (code) return `${code[1]}${code[2]}`;
    const m = k.match(/^([A-Ga-g])([#b]?)\s*(m|min|minor|maj|major)?$/);
    if (!m) return null;
    const minor = /^m(in|inor)?$/.test(m[3] || '');
    return CAMELOT[`${m[1].toLowerCase()}${m[2]}${minor ? 'm' : ''}`] || null;
}

// How well two keys mix: 0 same key, 1 a neighbour or the relative key, 2 otherwise or unknown.
export function keyDistance(a, b) {
    const x = camelot(a), y = camelot(b);
    if (!x || !y) return 2;
    if (x === y) return 0;
    const [nx, lx] = [parseInt(x, 10), x.slice(-1)];
    const [ny, ly] = [parseInt(y, 10), y.slice(-1)];
    if (lx === ly && (Math.abs(nx - ny) === 1 || Math.abs(nx - ny) === 11)) return 1;
    if (nx === ny && lx !== ly) return 1;
    return 2;
}

const step = (gap) => Math.floor(gap / TEMPO_STEP);

// Tempo gap in BPM, counting half and double time as the same tempo. Unknown is far.
export function bpmGap(a, b) {
    const x = Number(a), y = Number(b);
    if (!(x > 0) || !(y > 0)) return 99;
    return Math.min(Math.abs(x - y), Math.abs(x * 2 - y), Math.abs(x - y * 2));
}

// Songs ranked against the one on air, best first: key, then tempo step, then what this DJ
// tends to take, then the exact tempo. With nothing on air, the set's own order.
export function rank(list = [], onAir = null, taste = null) {
    const songs = list.filter((t) => t && typeof t.id === 'string' && t.id);
    if (!onAir) return songs.map((t, i) => ({ t, k: 2, g: 99, i }));
    return songs
        .map((t, i) => ({ t, k: keyDistance(onAir.key, t.key), g: bpmGap(onAir.bpm, t.bpm), s: scoreOf(taste, t.artist), i }))
        .sort((p, q) => p.k - q.k || step(p.g) - step(q.g) || q.s - p.s || p.g - q.g || p.i - q.i);
}

// The rules' own reason for a song, short and plain.
export function rulesWhy(r, onAir, taste = null) {
    if (!onAir) return 'next in the set';
    const parts = [];
    if (r.k === 0) parts.push('same key');
    else if (r.k === 1) parts.push('key mixes');
    if (r.g < 99) {
        const d = Math.round(Number(r.t.bpm) - Number(onAir.bpm));
        parts.push(r.g <= 0.5 ? 'same tempo' : `${d > 0 ? '+' : ''}${d} BPM`);
    }
    const n = takenOf(taste, r.t.artist);
    if (n > 0) parts.push(`you took ${n} from this artist`);
    return (parts.join(', ') || 'closest fit left in the set').slice(0, WHY_MAX);
}

// The rules' pick: { id, why } or null when the set has nothing left.
export function rulesPick(list, onAir, taste = null) {
    const r = rank(list, onAir, taste)[0];
    return r ? { id: r.t.id, why: rulesWhy(r, onAir, taste) } : null;
}

// What the model is asked. Song fields only: titles, artists, tempo and key, never a link.
export function modelPrompt(top, onAir) {
    const line = (t) => `${t.id} | ${String(t.title).slice(0, 80)} | ${String(t.artist).slice(0, 60)} | ${t.bpm ?? '?'} BPM | key ${t.key ?? '?'}`;
    return [
        'You are DJ ZAO, picking the next song in a live DJ set. Pick exactly one of the candidates.',
        onAir ? `On air now: ${String(onAir.title || '').slice(0, 80)} by ${String(onAir.artist || '').slice(0, 60)}, ${onAir.bpm ?? '?'} BPM, key ${onAir.key ?? '?'}.` : 'Nothing is on air yet.',
        'Candidates (id | title | artist | BPM | key):',
        ...top.map(line),
        `Answer with JSON only: {"id": "<one candidate id>", "why": "<reason for the DJ, plain words, under ${WHY_MAX} characters, no links>"}`,
    ].join('\n');
}

// A reason the bar must never show: any link (a scheme, www., or a bare domain such as
// shop.org or x.io/path) or any markup (HTML tags or entities, Markdown brackets, code,
// emphasis, headings, tables). The desk escapes it again; this is the agent's own guard.
const LINK = /[a-z][a-z0-9+.-]*:\/\/|\b(?:https?|mailto|ftp|data|javascript):|www\.|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b/i;
const MARKUP = /[<>\[\]{}`*_#|\\]|&#?[a-z0-9]+;/i;
// Checked after NFKC, so fullwidth or other look-alike forms (＜b＞, ［x］, ｗｗｗ．) count as the real thing.
export const unsafeWhy = (why) => { const n = String(why ?? '').normalize('NFKC'); return LINK.test(n) || MARKUP.test(n); };

// The model's answer, checked: the id must be one of the candidates, the reason plain text with
// no link. Null when anything is off, and the rules' pick stands.
export function readModelAnswer(text, top) {
    const m = String(text ?? '').match(/\{[\s\S]*\}/);
    if (!m) return null;
    let j;
    try { j = JSON.parse(m[0]); } catch (e) { return null; }
    const id = typeof j?.id === 'string' ? j.id.trim() : '';
    if (!top.some((t) => t.id === id)) return null;
    const why = typeof j.why === 'string' ? j.why.normalize('NFKC').replace(/\s+/g, ' ').trim() : '';
    if (!why || unsafeWhy(why)) return null;
    return { id, why: why.slice(0, WHY_MAX) };
}
