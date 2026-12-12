// Record a transition, replay it with one click, either direction.   node web/dj/TransitionMacro.test.mjs
import { compress, mirror, valuesAt, toBeats, fromBeats, outgoing, TransitionMacro } from './TransitionMacro.js';

let failed = 0, passed = 0;
const check = (label, cond) => { cond ? passed++ : failed++; console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const near = (a, b, e = 1) => Math.abs(a - b) <= e;

// compress keeps moves, drops still frames, keeps the last
const still = { 'vol-a': 80, 'vol-b': 0, crossfader: 50 };
const fr = [{ t: 0, v: still }, { t: 50, v: still }, { t: 100, v: { ...still, 'vol-b': 40 } }, { t: 150, v: { ...still, 'vol-b': 40 } }];
const c = compress(fr);
check('compress drops frames where nothing moved', c.length === 3 && c[1].t === 100);
check('compress keeps the last frame', c[c.length - 1].t === 150);

// mirror swaps decks and flips the crossfader
const m = mirror({ from: 'A', frames: [{ t: 0, v: { 'vol-a': 80, 'vol-b': 10, 'eq-a-low': -24, 'eq-b-low': 0, crossfader: 20 } }] });
const v0 = m.frames[0].v;
check('mirror: from A becomes from B', m.from === 'B');
check('mirror: volumes swap', v0['vol-a'] === 10 && v0['vol-b'] === 80);
check('mirror: EQ swaps', v0['eq-b-low'] === -24 && v0['eq-a-low'] === 0);
check('mirror: crossfader flips', v0.crossfader === 80);

// valuesAt draws straight lines between frames
const line = [{ t: 0, v: { 'vol-b': 0 } }, { t: 8, v: { 'vol-b': 80 } }];
check('halfway is halfway', valuesAt(line, 4)['vol-b'] === 40);
check('before start holds the first value', valuesAt(line, -1)['vol-b'] === 0);
check('after end holds the last value', valuesAt(line, 99)['vol-b'] === 80);

// beats follow tempo
check('2 s at 120 BPM is 4 beats', toBeats(2000, 120) === 4);
check('4 beats at 60 BPM is 4 s', fromBeats(4, 60) === 4000);
check('no BPM keeps milliseconds', toBeats(1500, null) === 1500);

// outgoing: the deck the room hears
check('A playing loud on A side is outgoing', outgoing({ A: { playing: true }, B: { playing: false }, vol: { A: 80, B: 80 }, xf: 50 }) === 'A');
check('crossfader on B with both playing: B is outgoing', outgoing({ A: { playing: true }, B: { playing: true }, vol: { A: 80, B: 80 }, xf: 90 }) === 'B');

// End to end with a fake mixer: record A into B, replay B into A mirrored.
const els = {};
const el = (id, value) => (els[id] = { value: String(value), events: 0, dispatchEvent() { this.events++; } });
el('vol-a', 80); el('vol-b', 0); el('eq-a-low', 0); el('eq-b-low', -24); el('crossfader', 50);
const store = {}; globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
globalThis.Event = class { constructor(type) { this.type = type; } };
const mkDeck = (playing) => ({ isLoaded: true, isPlaying: playing, currentRate: 1, getBPM: () => 120, play() { this.isPlaying = true; } });
const dj = { decks: { A: mkDeck(true), B: mkDeck(false) } };
const tm = new TransitionMacro(dj);             // no document yet: builds no UI
globalThis.document = { getElementById: (id) => els[id] || null };

tm.record();
check('recording starts from Deck A', tm.rec?.from === 'A');
await wait(80);
dj.decks.B.isPlaying = true;                    // DJ drops B
els['vol-b'].value = '80'; els['eq-b-low'].value = '0';
await wait(80);
els['eq-a-low'].value = '-24'; els['vol-a'].value = '0';
await wait(80);
tm.stop();
check('stop saves one transition', tm.macros.length === 1);
check('it is stored in beats', tm.macros[0].beats === true && tm.macros[0].length > 0);
check('it remembers when B was started', tm.macros[0].startInto !== null);
check('it is kept in storage', JSON.parse(store['djzao-transitions']).length === 1);

// Now B is the song; A is loaded but stopped, faders where the last mix left them.
dj.decks.A.isPlaying = false;
tm.play(0);
await wait(fromBeats(tm.macros[0].length, 120) + 120);
check('replay ran the other way: Deck A started', dj.decks.A.isPlaying === true);
check('Deck A came up', near(parseFloat(els['vol-a'].value), 80));
check('Deck B went down', near(parseFloat(els['vol-b'].value), 0));
check('Deck B bass went out', near(parseFloat(els['eq-b-low'].value), -24));
check('faders fired input events so the audio follows', els['vol-a'].events > 0 && els['vol-b'].events > 0);
check('replay finished and cleared itself', tm.playing === null);

tm.remove(0);
check('delete removes it', tm.macros.length === 0 && JSON.parse(store['djzao-transitions']).length === 0);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
