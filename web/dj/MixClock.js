// MixClock.js — where am I in the mix, at a glance ("guitar hero style", Zaal, 12 Dec).
// Under the crossfader: four beat lights per deck (both rows flash together when the decks
// are in step), the bar inside the phrase, and a countdown to the next phrase. A phrase is
// 16 beats, the same as the phrase lines BeatGridOverlay draws on the waveform.
// clockAt and onAir are pure: see MixClock.test.mjs.

export const PHRASE_BEATS = 16;

// Position of a deck at t seconds and bpm (grid from 0, as Deck._buildBeatGrid builds it).
export function clockAt(t, bpm) {
    if (!bpm || !(t >= 0)) return null;
    const beatLen = 60 / bpm;
    const n = Math.floor(t / beatLen + 1e-6);         // beats passed
    const inPhrase = n % PHRASE_BEATS;                // 0..15
    const barsPerPhrase = PHRASE_BEATS / 4;
    return {
        beat: (n % 4) + 1,                            // 1..4
        bar: Math.floor(inPhrase / 4) + 1,            // 1..4
        barsPerPhrase,
        barsToPhrase: barsPerPhrase - Math.floor(inPhrase / 4),   // 4..1, counting the bar you're in
        phase: (t / beatLen) % 1,                     // 0..1 inside the beat
    };
}

// Which deck the room hears: playing, louder after the crossfader. null when neither plays.
export function onAir(s) {
    const g = (d) => (s[d].playing ? s.vol[d] * (d === 'A' ? 100 - s.xf : s.xf) : -1);
    const a = g('A'), b = g('B');
    if (a < 0 && b < 0) return null;
    return a >= b ? 'A' : 'B';
}

// How far apart two decks' beats are, in fractions of a beat (-0.5..0.5). null if unknown.
export function beatOffset(ca, cb) {
    if (!ca || !cb) return null;
    let d = cb.phase - ca.phase;
    if (d > 0.5) d -= 1; if (d < -0.5) d += 1;
    return d;
}

export class MixClock {
    constructor(djPlayer) {
        this.dj = djPlayer;
        if (typeof document === 'undefined') return;
        this._build();
        this._loop = this._loop.bind(this);
        this._last = 0;
        requestAnimationFrame(this._loop);
    }

    _build() {
        const host = document.querySelector('.crossfader-section');
        const el = document.createElement('div');
        el.id = 'mix-clock';
        el.className = 'mix-clock';
        el.setAttribute('aria-hidden', 'true');      // a visual readout; the decks carry the real state
        el.innerHTML = ['A', 'B'].map((d) => `
            <div class="mc-row mc-${d.toLowerCase()}"><span class="mc-d">${d}</span>
                ${[1, 2, 3, 4].map((i) => `<i data-b="${i}"></i>`).join('')}
                <span class="mc-bar"></span></div>`).join('') +
            '<div class="mc-next"></div>';
        if (host) host.insertAdjacentElement('afterend', el); else document.body.appendChild(el);
        this.el = el;
        const st = document.createElement('style');
        st.textContent = `
            .mix-clock{margin:8px auto 0;padding:8px 10px;max-width:260px;border-radius:10px;background:#0a0f1a99;border:1px solid #1d2a3f;font:600 11px/1.2 ui-monospace,monospace;color:#8fa3bf}
            .mc-row{display:flex;align-items:center;gap:6px;margin:3px 0}.mc-d{width:12px;font-weight:800}
            .mc-row i{width:14px;height:14px;border-radius:50%;background:#1a2436;display:inline-block}
            .mc-a .on{background:#00d4ff;box-shadow:0 0 8px #00d4ff}.mc-b .on{background:#ff6b35;box-shadow:0 0 8px #ff6b35}
            .mc-row i[data-b="1"]{outline:1px solid #ffffff33}
            .mc-bar{margin-left:auto;padding-left:6px;font-size:10px;white-space:nowrap}.mc-row.air .mc-d{color:#fff}
            .mc-next{margin-top:4px;text-align:center;color:#ffcf5a;min-height:1.2em;font-size:10px;white-space:nowrap}
            .mc-next.sync{color:#3ddc84}`;
        document.head.appendChild(st);
    }

    _state() {
        const d = this.dj?.decks || {}, num = (id, x) => { const v = parseFloat(document.getElementById(id)?.value); return Number.isFinite(v) ? v : x; };
        const deck = (k) => {
            const x = d[k], bpm = x?.getBPM?.() ? x.getBPM() * (x.currentRate || 1) : null;
            const t = x?.wavesurfer?.getCurrentTime?.();
            return { playing: !!x?.isPlaying, clock: x?.isLoaded ? clockAt(t, x?.getBPM?.() || null) : null, bpm };
        };
        return { A: deck('A'), B: deck('B'), vol: { A: num('vol-a', 80), B: num('vol-b', 80) }, xf: num('crossfader', 50) };
    }

    _loop(ts) {
        requestAnimationFrame(this._loop);
        if (ts - this._last < 50) return;          // 20 updates a second is plenty for lights
        this._last = ts;
        const s = this._state();
        const air = onAir(s);
        for (const k of ['A', 'B']) {
            const row = this.el.querySelector(`.mc-${k.toLowerCase()}`);
            const c = s[k].clock;
            row.classList.toggle('air', air === k);
            row.querySelectorAll('i').forEach((i) => i.classList.toggle('on', !!c && s[k].playing && Number(i.dataset.b) === c.beat));
            row.querySelector('.mc-bar').textContent = c ? `bar ${c.bar}/${c.barsPerPhrase}` : '';
        }
        const next = this.el.querySelector('.mc-next');
        const c = air ? s[air].clock : null;
        const off = s.A.playing && s.B.playing ? beatOffset(s.A.clock, s.B.clock) : null;
        if (off !== null && Math.abs(off) < 0.06) { next.textContent = 'in step'; next.className = 'mc-next sync'; }
        else if (c) { next.textContent = c.barsToPhrase === 1 ? 'phrase this bar' : `phrase in ${c.barsToPhrase} bars`; next.className = 'mc-next'; }
        else { next.textContent = ''; next.className = 'mc-next'; }
    }
}
