// MixMatch.js — the song list shows what mixes with the song on air (doc 2783, idea 2).
// Each row is compared with the deck the room hears: MIXES = key and tempo both fit,
// TEMPO = tempo fits but the key clashes or is unknown. Songs on a deck say ON A / ON B.
// Words as well as colour, so it reads without colour. matchFor and airDeck are pure:
// see MixMatch.test.mjs.
import { keyRelation } from './SwitchPad.js';
import { tempoGap } from './DjMixz.js';

export const TEMPO_FITS = 6;                       // percent, inside the pitch fader's 8
const GOOD_KEYS = new Set(['same', 'up1', 'down1', 'flip']);

// 'mixes' | 'tempo' | '' for a candidate against the song on air.
export function matchFor(cur, cand, harmonic) {
    const { pct } = tempoGap(cur, cand);
    if (pct === null || Math.abs(pct) > TEMPO_FITS) return '';
    return GOOD_KEYS.has(keyRelation(harmonic, cur.key, cand.key)) ? 'mixes' : 'tempo';
}

// The deck the room hears: playing, louder after the crossfader. null when nothing plays.
export function airDeck(s) {
    const g = (d) => (s[d].playing ? s.vol[d] * (d === 'A' ? 100 - s.xf : s.xf) : -1);
    const a = g('A'), b = g('B');
    return a < 0 && b < 0 ? null : a >= b ? 'A' : 'B';
}

const LABEL = { mixes: 'MIXES', tempo: 'TEMPO' };

export class MixMatch {
    constructor(djPlayer, harmonic) {
        this.dj = djPlayer;
        this.harmonic = harmonic;
        if (typeof document === 'undefined') return;
        const st = document.createElement('style');
        st.textContent = `
            .mm-tag{margin-left:8px;padding:2px 6px;border-radius:6px;font:700 12px/1.2 ui-monospace,monospace;white-space:nowrap}
            .mm-mixes{background:#3ddc8422;color:#3ddc84}.mm-tempo{background:#ffcf5a22;color:#ffcf5a}.mm-on{background:#00d4ff22;color:#00d4ff}`;
        document.head.appendChild(st);
        setInterval(() => this.paint(), 1500);     // a song lasts minutes; this is plenty
    }

    _num(id, x) { const v = parseFloat(document.getElementById(id)?.value); return Number.isFinite(v) ? v : x; }

    paint() {
        if (document.hidden) return;
        const d = this.dj?.decks || {};
        const air = airDeck({ A: { playing: !!d.A?.isPlaying }, B: { playing: !!d.B?.isPlaying }, vol: { A: this._num('vol-a', 80), B: this._num('vol-b', 80) }, xf: this._num('crossfader', 50) });
        const deck = air ? d[air] : null;
        const cur = deck ? { bpm: (deck.getBPM?.() || 0) * (deck.currentRate || 1), key: deck.getKey?.() } : null;
        const on = {};
        for (const k of ['A', 'B']) { const t = d[k]?.isLoaded && d[k].metadata?.metadata?.title; if (t) on[t.trim()] = k; }
        for (const cell of document.querySelectorAll('td.lib-title')) {
            const row = cell.parentElement;
            const title = (cell.querySelector('span:not(.mm-tag)')?.textContent || '').trim();
            let kind = '', text = '';
            if (on[title]) { kind = 'on'; text = `ON ${on[title]}`; }
            else if (cur) {
                kind = matchFor(cur, { bpm: row.querySelector('.lib-bpm')?.textContent, key: row.querySelector('.lib-key')?.textContent }, this.harmonic);
                text = LABEL[kind] || '';
            }
            let tag = cell.querySelector('.mm-tag');
            if (!text) { tag?.remove(); continue; }
            if (tag?.textContent === text) continue;   // nothing changed: leave the page alone
            if (!tag) { tag = document.createElement('span'); cell.appendChild(tag); }
            tag.className = `mm-tag mm-${kind}`;
            tag.textContent = text;
        }
    }
}
