// The song list marks what mixes with the song on air.   node web/dj/MixMatch.test.mjs
import { matchFor, airDeck } from './MixMatch.js';
import { HarmonicMixer } from './HarmonicMixer.js';

let failed = 0, passed = 0;
const check = (label, cond) => { cond ? passed++ : failed++; console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}`); };
const h = new HarmonicMixer();
const cur = { bpm: 120, key: 'A minor' };          // 8A
const m = (bpm, key) => matchFor(cur, { bpm, key }, h);

check('same key, close tempo: mixes', m('122', 'A minor') === 'mixes');
check('next door on the wheel (E minor): mixes', m('118', 'E minor') === 'mixes');
check('relative major (C major): mixes', m('120', 'C major') === 'mixes');
check('clashing key, close tempo: tempo only', m('121', 'D# minor') === 'tempo');
check('no key, close tempo: tempo only', m('120', '-') === 'tempo');
check('same key, far tempo: no mark', m('140', 'A minor') === '');
check('half time counts as a tempo fit', m('60', 'A minor') === 'mixes');
check('no BPM: no mark', m('-', 'A minor') === '');

const st = (a, b, xf) => ({ A: { playing: a }, B: { playing: b }, vol: { A: 80, B: 80 }, xf });
check('nothing playing: no deck on air', airDeck(st(false, false, 50)) === null);
check('crossfader on B: B on air', airDeck(st(true, true, 90)) === 'B');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
