// Mix clock: beat, bar in the phrase, countdown, who is on air, in step.   node web/dj/MixClock.test.mjs
import { clockAt, onAir, beatOffset, PHRASE_BEATS } from './MixClock.js';

let failed = 0, passed = 0;
const check = (label, cond) => { cond ? passed++ : failed++; console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}`); };

// 120 BPM: a beat is 0.5 s, a bar 2 s, a phrase (16 beats) 8 s.
check('phrase is 16 beats, like the waveform lines', PHRASE_BEATS === 16);
const c0 = clockAt(0, 120);
check('start: beat 1, bar 1, 4 bars to the next phrase', c0.beat === 1 && c0.bar === 1 && c0.barsToPhrase === 4);
const c1 = clockAt(1.6, 120);                 // beat index 3
check('1.6 s: beat 4 of bar 1', c1.beat === 4 && c1.bar === 1);
const c2 = clockAt(2.0, 120);                 // exactly on bar 2
check('2.0 s: beat 1 of bar 2, 3 bars to go', c2.beat === 1 && c2.bar === 2 && c2.barsToPhrase === 3);
const c3 = clockAt(7.9, 120);
check('7.9 s: bar 4, the next phrase is this bar', c3.bar === 4 && c3.barsToPhrase === 1);
const c4 = clockAt(8.0, 120);
check('8.0 s: a new phrase starts at bar 1', c4.bar === 1 && c4.beat === 1);
check('no BPM gives no clock', clockAt(3, null) === null);
check('no time gives no clock', clockAt(undefined, 120) === null);

const st = (aPlay, bPlay, xf, va = 80, vb = 80) => ({ A: { playing: aPlay }, B: { playing: bPlay }, vol: { A: va, B: vb }, xf });
check('nothing playing: nobody on air', onAir(st(false, false, 50)) === null);
check('only B playing: B on air', onAir(st(false, true, 50)) === 'B');
check('both playing, crossfader on B: B on air', onAir(st(true, true, 85)) === 'B');
check('both playing, B volume down: A on air', onAir(st(true, true, 50, 80, 5)) === 'A');

const a = clockAt(10.0, 120), b = clockAt(20.02, 120);
check('decks 0.02 s apart are close to in step', Math.abs(beatOffset(a, b)) < 0.06);
const b2 = clockAt(20.25, 120);
check('half a beat apart reads as 0.5 off', Math.abs(Math.abs(beatOffset(a, b2)) - 0.5) < 1e-6);
check('offset wraps to the nearer side', Math.abs(beatOffset({ phase: 0.95 }, { phase: 0.05 }) - 0.1) < 1e-9);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
