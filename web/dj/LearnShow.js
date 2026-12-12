// LearnShow.js — "Show me" and "Auto" for Learn mode.
// Show me does the current step on the real mixer, slowly and on the beat, so the DJ can watch
// it once and then do it by hand. Auto chains every step into a full mix. The faders move the
// same way a hand or a controller moves them (value + input event), so the audio follows.
// SHOW, canShow and msToNextBar are pure: see LearnShow.test.mjs.

// What each step does. ramp: slide a control to a value over N beats. set: snap it.
// play: start a deck (onBar: wait for the next bar of Deck A first). sync: match B to A.
export const SHOW = {
    'play-a': [{ play: 'A' }],
    'load-b': null,
    'prep-b': [{ ramp: 'vol-b', to: 0, beats: 2 }, { ramp: 'eq-b-low', to: -24, beats: 2 }],
    'match-tempo': [{ sync: 'B' }],
    'start-b': [{ play: 'B', onBar: true }],
    'raise-b': [{ ramp: 'vol-b', to: 80, beats: 16 }],
    'bass-swap': [{ set: 'eq-a-low', to: -24 }, { set: 'eq-b-low', to: 0 }],
    'out-a': [{ ramp: 'vol-a', to: 0, beats: 8 }],
};

// Can this step be shown right now? Returns '' when yes, or the reason in plain words.
export function canShow(id, s) {
    if (!(id in SHOW)) return 'Nothing to show here.';
    if (SHOW[id] === null) return 'Pick a song in the list and tap its B button. That one is yours.';
    if (id === 'play-a' && !s.A.loaded) return 'Load a song on Deck A first: tap A on any song in the list.';
    if (id === 'start-b' && !s.B.loaded) return 'Load a song on Deck B first.';
    return '';
}

// Milliseconds until the next bar (4 beats) of a deck at time t seconds and bpm.
export function msToNextBar(t, bpm) {
    if (!bpm) return 0;
    const bar = (4 * 60) / bpm;
    const left = bar - (t % bar);
    return left >= bar - 0.02 ? 0 : Math.round(left * 1000);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs SHOW steps against a page. decks and doc are passed in so tests can fake them.
export class LearnShow {
    constructor(decks, doc) { this.decks = decks; this.doc = doc; this.stopped = false; }

    stop() { this.stopped = true; }

    _bpm() {
        const a = this.decks?.A, b = a?.getBPM?.();
        return b ? b * (a.currentRate || 1) : 120;
    }

    _setVal(id, v) {
        const el = this.doc.getElementById(id); if (!el) return;
        el.value = String(v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }

    async _ramp(id, to, beats) {
        const el = this.doc.getElementById(id); if (!el) return;
        const from = parseFloat(el.value) || 0;
        const ms = (beats * 60000) / this._bpm();
        const start = Date.now();
        while (!this.stopped) {
            const k = Math.min(1, (Date.now() - start) / ms);
            this._setVal(id, from + (to - from) * k);
            if (k >= 1) break;
            await wait(30);
        }
    }

    // Do one step. Ramps in the same step run side by side.
    async run(id) {
        const acts = SHOW[id] || [];
        const jobs = [];
        for (const a of acts) {
            if (this.stopped) break;
            if (a.ramp) jobs.push(this._ramp(a.ramp, a.to, a.beats));
            else if (a.set) this._setVal(a.set, a.to);
            else if (a.sync) { const a0 = this.decks?.A; const bpmA = a0?.getBPM?.() ? a0.getBPM() * (a0.currentRate || 1) : null; if (bpmA) this.decks?.B?.syncTo?.(bpmA); }
            else if (a.play) {
                if (a.onBar) {
                    const t = this.decks?.A?.wavesurfer?.getCurrentTime?.() || 0;
                    await wait(msToNextBar(t, this._bpm()));
                }
                const d = this.decks?.[a.play];
                if (d?.isLoaded && !d.isPlaying && !this.stopped) d.play();
            }
        }
        await Promise.all(jobs);
    }
}
