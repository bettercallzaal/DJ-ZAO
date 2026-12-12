// TransitionMacro.js — record your own transition once, replay it with one click.
// While recording, the mixer is sampled (volume, EQ, crossfader, and the moment the incoming
// deck starts), so moves from a controller are caught too: MIDI writes the same faders.
// Time is kept in beats of the outgoing song, so a replay follows the tempo of whatever is
// playing. A transition recorded A into B plays B into A mirrored.
// Pure parts (compress, mirror, valuesAt, toBeats) run under node: see TransitionMacro.test.mjs.

import { dock } from './LearnMode.js';

export const CONTROLS = ['vol-a', 'vol-b', 'eq-a-high', 'eq-a-mid', 'eq-a-low', 'eq-b-high', 'eq-b-mid', 'eq-b-low', 'crossfader'];
const KEY = 'djzao-transitions';
const SAMPLE_MS = 50;

// Keep only frames where something moved, plus the first and last.
export function compress(frames) {
    const out = [];
    for (let i = 0; i < frames.length; i++) {
        const f = frames[i], prev = out[out.length - 1];
        const moved = !prev || CONTROLS.some((c) => Math.abs((f.v[c] ?? 0) - (prev.v[c] ?? 0)) >= 0.5);
        if (moved || i === frames.length - 1) out.push(f);
    }
    return out;
}

// Swap the decks: a <-> b, crossfader flipped.
export function mirror(macro) {
    const swap = (c) => c.replace(/-a(-|$)/, '-@$1').replace(/-b(-|$)/, '-a$1').replace(/-@(-|$)/, '-b$1');
    return {
        ...macro,
        from: macro.from === 'A' ? 'B' : 'A',
        frames: macro.frames.map((f) => {
            const v = {};
            for (const [c, x] of Object.entries(f.v)) v[swap(c)] = c === 'crossfader' ? 100 - x : x;
            return { t: f.t, v };
        }),
    };
}

// Control values at time t (same unit as the frames), straight lines between frames.
export function valuesAt(frames, t) {
    if (!frames.length) return {};
    if (t <= frames[0].t) return { ...frames[0].v };
    const last = frames[frames.length - 1];
    if (t >= last.t) return { ...last.v };
    let i = 1;
    while (frames[i].t < t) i++;
    const a = frames[i - 1], b = frames[i], k = (t - a.t) / (b.t - a.t || 1);
    const v = {};
    for (const c of Object.keys(b.v)) v[c] = (a.v[c] ?? b.v[c]) + ((b.v[c] - (a.v[c] ?? b.v[c])) * k);
    return v;
}

// Milliseconds to beats at a BPM (beats stay ms when there is no BPM).
export function toBeats(ms, bpm) { return bpm ? (ms / 60000) * bpm : ms; }
export function fromBeats(beats, bpm) { return bpm ? (beats / bpm) * 60000 : beats; }

// Which deck is the room hearing: playing, and louder after the crossfader.
export function outgoing(s) {
    const gain = (d) => (s[d].playing ? s.vol[d] * (d === 'A' ? (100 - s.xf) : s.xf) : -1);
    return gain('A') >= gain('B') ? 'A' : 'B';
}

export function loadMacros(storage = globalThis.localStorage) {
    try { return JSON.parse(storage?.getItem(KEY) || '[]'); } catch { return []; }
}
export function saveMacros(list, storage = globalThis.localStorage) {
    try { storage?.setItem(KEY, JSON.stringify(list)); } catch { /* private mode: keep in memory */ }
}

export class TransitionMacro {
    constructor(djPlayer) {
        this.dj = djPlayer;
        this.macros = loadMacros();
        this.rec = null;
        this.playing = null;
        if (typeof document === 'undefined') return;
        this._build();
    }

    _read() {
        const v = {};
        for (const c of CONTROLS) { const x = parseFloat(document.getElementById(c)?.value); if (Number.isFinite(x)) v[c] = x; }
        return v;
    }
    _state() {
        const d = this.dj?.decks || {};
        const v = this._read();
        return {
            A: { playing: !!d.A?.isPlaying }, B: { playing: !!d.B?.isPlaying },
            vol: { A: v['vol-a'] ?? 80, B: v['vol-b'] ?? 80 }, xf: v.crossfader ?? 50,
        };
    }
    _bpm(id) { const d = this.dj?.decks?.[id]; const b = d?.getBPM?.(); return b ? b * (d.currentRate || 1) : null; }

    record() {
        if (this.rec) return this.stop();
        const from = outgoing(this._state());
        const into = from === 'A' ? 'B' : 'A';
        const start = performance.now();
        const intoWasPlaying = !!this.dj?.decks?.[into]?.isPlaying;
        this.rec = { from, bpm: this._bpm(from), frames: [], startIntoAt: null };
        this.rec.timer = setInterval(() => {
            const t = performance.now() - start;
            this.rec.frames.push({ t, v: this._read() });
            if (!intoWasPlaying && this.rec.startIntoAt === null && this.dj?.decks?.[into]?.isPlaying) this.rec.startIntoAt = t;
        }, SAMPLE_MS);
        this._render();
    }

    stop() {
        const r = this.rec; if (!r) return;
        clearInterval(r.timer);
        this.rec = null;
        const frames = compress(r.frames).map((f) => ({ t: toBeats(f.t, r.bpm), v: f.v }));
        if (frames.length < 2) { this._render('Nothing moved. Hit record, then move the faders.'); return; }
        const n = this.macros.length + 1;
        this.macros.push({
            name: `My transition ${n}`, from: r.from, beats: !!r.bpm, frames,
            startInto: r.startIntoAt === null ? null : toBeats(r.startIntoAt, r.bpm),
            length: frames[frames.length - 1].t,
        });
        saveMacros(this.macros);
        this._render(`Saved. ${r.bpm ? Math.round(frames[frames.length - 1].t) + ' beats' : Math.round(frames[frames.length - 1].t / 1000) + ' s'}.`);
    }

    play(i) {
        if (this.playing) { clearInterval(this.playing.tick); this.playing = null; this._render('Stopped.'); return; }
        let m = this.macros[i]; if (!m) return;
        const from = outgoing(this._state());
        if (from !== m.from) m = mirror(m);
        const into = from === 'A' ? 'B' : 'A';
        const bpm = m.beats ? this._bpm(from) || 120 : null;
        const startMs = performance.now();
        let started = false;
        const step = () => {
            const tUnit = toBeats(performance.now() - startMs, bpm);
            const v = valuesAt(m.frames, tUnit);
            for (const [c, x] of Object.entries(v)) {
                const el = document.getElementById(c);
                if (el && Math.abs(parseFloat(el.value) - x) >= 0.25) { el.value = x; el.dispatchEvent(new Event('input', { bubbles: true })); }
            }
            if (!started && m.startInto !== null && tUnit >= m.startInto) {
                started = true;
                const d = this.dj?.decks?.[into];
                if (d?.isLoaded && !d.isPlaying) d.play();
            }
            if (tUnit >= m.length) { clearInterval(this.playing?.tick); this.playing = null; this._render('Done.'); return; }
        };
        // setInterval, not requestAnimationFrame: a mix must finish in a hidden tab too.
        this.playing = { tick: setInterval(step, 30) };
        step();
        this._render(`Playing ${m.name}, ${from} into ${into}. Tap again to stop.`);
    }

    remove(i) { this.macros.splice(i, 1); saveMacros(this.macros); this._render(); }

    _build() {
        const btn = document.createElement('button');
        btn.id = 'macro-btn'; btn.type = 'button';
        btn.textContent = 'MY TRANSITIONS'; btn.setAttribute('aria-expanded', 'false');
        btn.addEventListener('click', () => {
            this.panel.hidden = !this.panel.hidden;
            btn.setAttribute('aria-expanded', String(!this.panel.hidden));
            if (!this.panel.hidden) this._render();
        });
        dock(btn, 'learn-btn macro-btn');
        const p = document.createElement('section');
        p.id = 'macro-panel'; p.className = 'learn-panel macro-panel'; p.hidden = true; p.setAttribute('aria-live', 'polite');
        document.body.appendChild(p);
        this.panel = p;
        p.addEventListener('click', (e) => {
            const b = e.target.closest('button'); if (!b) return;
            const i = Number(b.dataset.i);
            if (b.dataset.act === 'rec') this.record();
            else if (b.dataset.act === 'play') this.play(i);
            else if (b.dataset.act === 'del') this.remove(i);
            else if (b.dataset.act === 'close') { p.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
        });
        const st = document.createElement('style');
        st.textContent = `
            .macro-btn{left:auto;right:16px}
            .macro-panel{left:auto;right:16px}
            .macro-row{display:flex;gap:8px;align-items:center;margin:6px 0}.macro-row span{flex:1}
            .macro-row button,.macro-rec{min-height:44px;padding:0 14px;border-radius:8px;border:1px solid #1d2a3f;background:#121a29;color:inherit;cursor:pointer}
            .macro-rec.on{background:#ff3b3b;border-color:#ff3b3b;color:#fff}`;
        document.head.appendChild(st);
    }

    _render(msg = '') {
        if (!this.panel || this.panel.hidden) return;
        const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const rows = this.macros.map((m, i) => `<div class="macro-row"><span>${esc(m.name)} <small>(${m.beats ? Math.round(m.length) + ' beats' : Math.round(m.length / 1000) + ' s'})</small></span>
            <button type="button" data-act="play" data-i="${i}" aria-label="Play ${esc(m.name)}">▶</button>
            <button type="button" data-act="del" data-i="${i}" aria-label="Delete ${esc(m.name)}">✕</button></div>`).join('');
        this.panel.innerHTML = `
            <div class="learn-head"><strong>My transitions</strong>
                <button type="button" class="learn-x" data-act="close" aria-label="Close">×</button></div>
            <p>Hit record, do your transition on the faders or the controller, hit stop. Then replay it with one tap, either direction.</p>
            <button type="button" class="macro-rec ${this.rec ? 'on' : ''}" data-act="rec">${this.rec ? '■ STOP AND SAVE' : '● RECORD A TRANSITION'}</button>
            <p class="learn-hint">${esc(msg)}</p>
            ${rows || '<p><small>No transitions saved yet.</small></p>'}`;
    }
}
