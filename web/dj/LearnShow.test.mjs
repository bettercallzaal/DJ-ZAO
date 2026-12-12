// Show me / Auto: each Learn step can be done for you, and in a row they make a full mix.
//   node web/dj/LearnShow.test.mjs
import { SHOW, canShow, msToNextBar, LearnShow } from './LearnShow.js';
import { LESSON, nextStep, snapshot } from './LearnMode.js';

let failed = 0, passed = 0;
const check = (label, cond) => { cond ? passed++ : failed++; console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}`); };

check('every lesson step has a Show entry', LESSON.every((s) => s.id in SHOW));
const base = { A: { loaded: false }, B: { loaded: false } };
check('loading B is always the DJ\'s own move', /tap its B button/.test(canShow('load-b', base)));
check('play A asks for a song first when A is empty', /Load a song on Deck A/.test(canShow('play-a', base)));
check('play A can be shown once A is loaded', canShow('play-a', { ...base, A: { loaded: true } }) === '');
check('next bar at 120 BPM from 0.5 s is 1.5 s away', msToNextBar(0.5, 120) === 1500);
check('right on the bar means now', msToNextBar(4, 120) === 0);
check('no BPM means now', msToNextBar(3, null) === 0);

// A fake mixer that a full Auto run plays through. 600 BPM keeps the ramps short in a test.
globalThis.Event = class { constructor(t) { this.type = t; } };
const inputs = { 'vol-a': 80, 'vol-b': 80, 'eq-a-low': 0, 'eq-b-low': 0, crossfader: 50 };
const doc = { getElementById: (id) => (id in inputs ? { get value() { return String(inputs[id]); }, set value(v) { inputs[id] = parseFloat(v); }, dispatchEvent() {} } : null) };
const deck = (bpm) => ({
    isLoaded: true, isPlaying: false, currentRate: 1, getBPM: () => bpm,
    play() { this.isPlaying = true; }, syncTo(t) { this.currentRate = t / bpm; },
    wavesurfer: { getCurrentTime: () => 0 },
});
const decks = { A: deck(600), B: deck(620) };
const done = [];
let steps = 0;
for (let guard = 0; guard < 20; guard++) {
    const s = snapshot(decks, doc);
    const i = nextStep(done, s);
    if (i >= LESSON.length) break;
    const why = canShow(LESSON[i].id, s);
    if (why) { check(`auto stops only where the DJ must act (${LESSON[i].id})`, LESSON[i].id === 'load-b'); done[i] = true; continue; }
    await new LearnShow(decks, doc).run(LESSON[i].id);
    steps++;
}
check('auto walks the whole lesson to the end', nextStep(done, snapshot(decks, doc)) === LESSON.length);
check('both decks ended up playing', decks.A.isPlaying && decks.B.isPlaying);
check('Deck B was synced to Deck A', Math.abs(600 - 620 * decks.B.currentRate) < 0.01);
check('Deck B ends up loud with its bass back', inputs['vol-b'] >= 79 && inputs['eq-b-low'] === 0);
check('Deck A ends with bass out and volume down', inputs['eq-a-low'] === -24 && inputs['vol-a'] <= 1);
check('seven steps were done for the DJ', steps === 7);

// Stop halts a ramp part way.
inputs['vol-a'] = 80;
const r = new LearnShow({ A: deck(60) }, doc);
const p = r.run('out-a');                       // 8 beats at 60 BPM = 8 s
await new Promise((res) => setTimeout(res, 150));
r.stop(); await p;
check('stop leaves the fader where it was, mid-ramp', inputs['vol-a'] < 80 && inputs['vol-a'] > 50);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
