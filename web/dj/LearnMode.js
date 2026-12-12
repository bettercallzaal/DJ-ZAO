// LearnMode.js — Learn mode: a guided first mix, A into B, one move at a time.
// Pick two songs, follow the card. Each step checks the live mixer, so it moves on by itself
// the moment the move is done, from the screen or from a real controller (MIDI writes the
// same faders, so any mapped controller, DDJ-SB3 included, is followed with no extra code).
// The checks are plain functions of a snapshot, so they are tested without a browser.

import { LearnShow, canShow } from './LearnShow.js';

export const LOW_KILL = -18;   // dB on the LOW knob that counts as "bass out"
export const BPM_CLOSE = 0.5;  // BPM gap that counts as matched

// One lesson: a clean blend with a bass swap. Text is what the DJ reads; check() passes on the snapshot.
export const LESSON = [
    {
        id: 'play-a',
        title: 'Start Deck A',
        say: 'Load a song on Deck A and press play. This is the song the room hears now.',
        check: (s) => s.A.loaded && s.A.playing,
    },
    {
        id: 'load-b',
        title: 'Load the next song',
        say: 'Load the next song on Deck B. Do not press play yet.',
        check: (s) => s.B.loaded,
    },
    {
        id: 'prep-b',
        title: 'Get Deck B ready',
        say: 'Pull Deck B volume all the way down and turn its LOW knob all the way left. Two basslines at once sound muddy.',
        check: (s) => s.vol.B <= 10 && s.eqLow.B <= LOW_KILL,
    },
    {
        id: 'match-tempo',
        title: 'Match the tempo',
        say: 'Move Deck B pitch fader until its BPM matches Deck A.',
        check: (s) => {
            const gap = bpmGap(s);
            return gap === null || Math.abs(gap) <= BPM_CLOSE;
        },
    },
    {
        id: 'start-b',
        title: 'Drop it on the one',
        say: 'Count Deck A: 1, 2, 3, 4. Press play on Deck B right on the next 1.',
        check: (s) => s.B.playing && s.A.playing,
    },
    {
        id: 'raise-b',
        title: 'Bring Deck B in',
        say: 'Slowly raise Deck B volume to the top over about 8 bars. Keep its LOW down.',
        check: (s) => s.vol.B >= 75,
    },
    {
        id: 'bass-swap',
        title: 'Bass swap',
        say: 'On the next 1, turn Deck A LOW all the way left and Deck B LOW back to the middle, both at once.',
        check: (s) => s.eqLow.A <= LOW_KILL && s.eqLow.B >= -3,
    },
    {
        id: 'out-a',
        title: 'Let Deck A go',
        say: 'Pull Deck A volume down (or slide the crossfader to B). Deck B is the song now.',
        check: (s) => s.vol.A <= 10 || s.xf >= 90 || !s.A.playing,
    },
];

// Effective BPM after the pitch fader. null when the song has no BPM yet.
export function liveBpm(d) {
    if (!d || !d.bpm) return null;
    return d.bpm * (d.rate || 1);
}

// Deck B minus Deck A, in BPM. null when either is unknown.
export function bpmGap(s) {
    const a = liveBpm(s.A), b = liveBpm(s.B);
    if (a === null || b === null) return null;
    return b - a;
}

// The first step not yet passed, counting in order. Steps already passed stay passed.
export function nextStep(done, s) {
    for (let i = 0; i < LESSON.length; i++) {
        if (done[i]) continue;
        if (LESSON[i].check(s)) { done[i] = true; continue; }
        return i;
    }
    return LESSON.length;
}

// A live line under the card: what to do right now, with the numbers.
export function hint(step, s) {
    const id = LESSON[step]?.id;
    if (id === 'prep-b') {
        const parts = [];
        if (s.vol.B > 10) parts.push(`Deck B volume is at ${Math.round(s.vol.B)}, take it to 0`);
        if (s.eqLow.B > LOW_KILL) parts.push(`Deck B LOW is at ${Math.round(s.eqLow.B)} dB, turn it left`);
        return parts.join('. ');
    }
    if (id === 'match-tempo') {
        const gap = bpmGap(s);
        if (gap === null) return 'No BPM on one of the songs. Tap the BPM button on that deck, or match by ear.';
        if (Math.abs(gap) <= BPM_CLOSE) return 'Matched.';
        const a = liveBpm(s.A).toFixed(1), b = liveBpm(s.B).toFixed(1);
        return gap > 0 ? `Deck B is ${b}, Deck A is ${a}. Pull B pitch down a little.`
                       : `Deck B is ${b}, Deck A is ${a}. Push B pitch up a little.`;
    }
    if (id === 'raise-b') return `Deck B volume: ${Math.round(s.vol.B)} of 100.`;
    if (id === 'bass-swap') {
        if (s.eqLow.A > LOW_KILL && s.eqLow.B >= -3) return 'Deck B bass is in. Now take Deck A LOW out.';
        if (s.eqLow.A <= LOW_KILL && s.eqLow.B < -3) return 'Deck A bass is out. Bring Deck B LOW back to the middle.';
    }
    return '';
}

// Read the live mixer into a plain snapshot. doc and decks are passed in so tests can fake them.
export function snapshot(decks, doc) {
    const num = (id, dflt) => { const v = parseFloat(doc.getElementById(id)?.value); return Number.isFinite(v) ? v : dflt; };
    const deck = (d) => ({
        loaded: !!d?.isLoaded,
        playing: !!d?.isPlaying,
        bpm: d?.getBPM?.() || null,
        rate: d?.currentRate || 1,
    });
    return {
        A: deck(decks?.A),
        B: deck(decks?.B),
        vol: { A: num('vol-a', 80), B: num('vol-b', 80) },
        eqLow: { A: num('eq-a-low', 0), B: num('eq-b-low', 0) },
        xf: num('crossfader', 50),
    };
}

// In the top bar next to LIBRARY when there is one, so it never sits over the decks or the song list.
export function dock(btn, floatClass) {
    const lib = document.getElementById('library-open');
    if (lib && lib.parentNode) { btn.className = 'btn-toolbar btn-sm learn-tb'; lib.parentNode.insertBefore(btn, lib); }
    else { btn.className = floatClass; document.body.appendChild(btn); }
}

// The panel. Opens from the LEARN button; polls the mixer only while open.
export class LearnMode {
    constructor(djPlayer) {
        this.dj = djPlayer;
        this.open = false;
        this.done = [];
        this.timer = null;
        if (typeof document === 'undefined') return;
        this._build();
    }

    _build() {
        const btn = document.createElement('button');
        btn.id = 'learn-mode-btn';
        btn.type = 'button';
        btn.textContent = 'LEARN';
        btn.title = 'Learn mode: a guided mix, step by step';
        btn.setAttribute('aria-expanded', 'false');
        btn.addEventListener('click', () => this.toggle());
        dock(btn, 'learn-btn');

        const p = document.createElement('section');
        p.id = 'learn-panel';
        p.className = 'learn-panel';
        p.hidden = true;
        p.setAttribute('aria-live', 'polite');
        p.innerHTML = `
            <div class="learn-head"><strong>Learn mode</strong>
                <span class="learn-count" id="learn-count"></span>
                <button type="button" class="learn-x" id="learn-close" aria-label="Close Learn mode">×</button></div>
            <h3 id="learn-title"></h3>
            <p id="learn-say"></p>
            <p class="learn-hint" id="learn-hint"></p>
            <div class="learn-acts"><button type="button" id="learn-show">Show me</button><button type="button" id="learn-auto">Auto: do the whole mix</button></div>
            <p class="learn-note" id="learn-note"></p>
            <ol class="learn-steps" id="learn-steps"></ol>
            <button type="button" class="learn-again" id="learn-again">Start over</button>`;
        document.body.appendChild(p);
        this.panel = p;
        p.querySelector('#learn-close').addEventListener('click', () => this.toggle(false));
        p.querySelector('#learn-again').addEventListener('click', () => { this._halt(); this.done = []; this._note(''); this.tick(); });
        p.querySelector('#learn-show').addEventListener('click', () => this.showMe());
        p.querySelector('#learn-auto').addEventListener('click', () => this.auto());

        const st = document.createElement('style');
        st.textContent = `
            .learn-btn{position:fixed;left:16px;bottom:16px;z-index:900;min-height:44px;padding:0 16px;border-radius:22px;border:1px solid #00d4ff;background:#0a0f1a;color:#00d4ff;font-weight:700;letter-spacing:.08em;cursor:pointer}
            .learn-btn[aria-expanded="true"]{background:#00d4ff;color:#0a0f1a}
            .learn-tb[aria-expanded="true"]{color:#00d4ff;border-color:#00d4ff}
            .learn-panel{position:fixed;left:16px;top:64px;z-index:900;width:min(360px,calc(100vw - 32px));max-height:70vh;overflow:auto;padding:16px;border-radius:12px;background:#0a0f1aee;border:1px solid #1d2a3f;color:#e8eef8;font-size:14px;line-height:1.45;box-shadow:0 8px 32px #0008}
            .learn-head{display:flex;align-items:center;gap:8px}.learn-count{opacity:.7;margin-left:auto;font-size:12px}
            .learn-x{min-width:44px;min-height:44px;background:none;border:0;color:inherit;font-size:22px;cursor:pointer}
            .learn-panel h3{margin:8px 0 4px;font-size:18px;color:#00d4ff}.learn-hint{color:#ffcf5a;min-height:1.2em}
            .learn-steps{margin:8px 0;padding-left:20px;font-size:12px;opacity:.85}.learn-steps .ok{color:#3ddc84;text-decoration:line-through}.learn-steps .now{color:#fff;font-weight:700}
            .learn-acts{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}.learn-acts button{min-height:44px;padding:0 14px;border-radius:8px;border:1px solid #00d4ff;background:#0d2230;color:#00d4ff;font-weight:700;cursor:pointer}
            .learn-acts button.on{background:#00d4ff;color:#0a0f1a}.learn-note{font-size:12px;opacity:.85;min-height:1em}
            .learn-again{min-height:44px;padding:0 14px;border-radius:8px;border:1px solid #1d2a3f;background:#121a29;color:inherit;cursor:pointer}
            @media (prefers-reduced-motion:no-preference){.learn-panel h3{transition:color .2s}}`;
        document.head.appendChild(st);
    }

    _note(t) { const n = this.panel?.querySelector('#learn-note'); if (n) n.textContent = t; }
    _halt() {
        this.runner?.stop(); this.runner = null; this.autoOn = false;
        this.panel?.querySelector('#learn-auto')?.classList.remove('on');
        this.panel?.querySelector('#learn-show')?.classList.remove('on');
    }

    // Do the current step on the real mixer once, so it can be watched and then copied.
    async showMe() {
        if (this.runner) { this._halt(); this._note('Stopped.'); return; }
        const s = snapshot(this.dj?.decks, document);
        const i = nextStep(this.done, s);
        if (i >= LESSON.length) { this._note('The mix is done. Start over to run it again.'); return; }
        const why = canShow(LESSON[i].id, s);
        if (why) { this._note(why); return; }
        this.runner = new LearnShow(this.dj?.decks, document);
        this.panel.querySelector('#learn-show').classList.add('on');
        this._note('Watch the faders. Then try the next one yourself.');
        await this.runner.run(LESSON[i].id);
        this._halt();
        this.tick();
    }

    // Every step in a row: a full mix done for you, on the beat.
    async auto() {
        if (this.autoOn) { this._halt(); this._note('Auto stopped. Take it from here.'); return; }
        this.autoOn = true;
        this.panel.querySelector('#learn-auto').classList.add('on');
        this._note('Auto is mixing. Tap again to take over at any step.');
        while (this.autoOn) {
            const s = snapshot(this.dj?.decks, document);
            const i = nextStep(this.done, s);
            if (i >= LESSON.length) { this._note('Auto finished the mix. Now try it yourself: Start over.'); break; }
            const why = canShow(LESSON[i].id, s);
            if (why) { this._note(why + ' Auto carries on after that.'); await new Promise((r) => setTimeout(r, 500)); continue; }
            this.runner = new LearnShow(this.dj?.decks, document);
            await this.runner.run(LESSON[i].id);
            this.runner = null;
            this.tick();
            await new Promise((r) => setTimeout(r, 400));
        }
        this._halt();
    }

    toggle(force) {
        this.open = force ?? !this.open;
        this.panel.hidden = !this.open;
        document.getElementById('learn-mode-btn')?.setAttribute('aria-expanded', String(this.open));
        clearInterval(this.timer);
        this.timer = null;
        if (!this.open) this._halt();
        if (this.open) { this.tick(); this.timer = setInterval(() => this.tick(), 250); }
    }

    tick() {
        const s = snapshot(this.dj?.decks, document);
        const i = nextStep(this.done, s);
        const $ = (id) => this.panel.querySelector(id);
        const total = LESSON.length;
        if (i >= total) {
            $('#learn-title').textContent = 'Clean mix. You did it.';
            $('#learn-say').textContent = 'Deck B is playing on its own. Load the next song on Deck A and run it again, B into A.';
            $('#learn-hint').textContent = '';
        } else {
            $('#learn-title').textContent = LESSON[i].title;
            $('#learn-say').textContent = LESSON[i].say;
            $('#learn-hint').textContent = hint(i, s);
        }
        $('#learn-count').textContent = `Step ${Math.min(i + 1, total)} of ${total}`;
        $('#learn-steps').innerHTML = LESSON.map((st, k) =>
            `<li class="${this.done[k] ? 'ok' : k === i ? 'now' : ''}">${st.title}</li>`).join('');
    }
}
