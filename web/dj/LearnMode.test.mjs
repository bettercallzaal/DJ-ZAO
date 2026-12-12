// Learn mode walks a full A-into-B mix and moves on from the live mixer.   node web/dj/LearnMode.test.mjs
import { LESSON, nextStep, hint, snapshot, bpmGap, LearnMode } from './LearnMode.js';

let failed = 0, passed = 0;
const check = (label, cond) => { cond ? passed++ : failed++; console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}`); };

// A fake mixer: DOM inputs by id, plus two decks.
const inputs = { 'vol-a': 80, 'vol-b': 80, 'eq-a-low': 0, 'eq-b-low': 0, crossfader: 50 };
const doc = { getElementById: (id) => (id in inputs ? { value: String(inputs[id]) } : null) };
const deck = (bpm) => ({ isLoaded: false, isPlaying: false, currentRate: 1, getBPM: () => bpm });
const decks = { A: deck(120), B: deck(124) };
const snap = () => snapshot(decks, doc);
const done = [];
const step = () => nextStep(done, snap());
const at = (id) => LESSON.findIndex((s) => s.id === id);

check('opens on step 1, start Deck A', step() === 0);
decks.A.isLoaded = true; decks.A.isPlaying = true;
check('Deck A playing moves to load B', step() === at('load-b'));
decks.B.isLoaded = true;
check('B loaded moves to prep B', step() === at('prep-b'));
check('prep hint names both moves', /volume is at 80/.test(hint(step(), snap())) && /LOW is at 0/.test(hint(step(), snap())));
inputs['vol-b'] = 0;
check('volume alone is not enough', step() === at('prep-b'));
inputs['eq-b-low'] = -24;
check('volume down + bass out moves to tempo', step() === at('match-tempo'));
check('B is 4 BPM fast: hint says pull down', /pull B pitch down/i.test(hint(step(), snap())));
check('gap is +4', bpmGap(snap()) === 4);
decks.B.currentRate = 120 / 124;
check('pitch fader to match moves to drop', step() === at('start-b'));
decks.B.isPlaying = true;
check('B playing moves to bring in', step() === at('raise-b'));
inputs['vol-b'] = 80;
check('B at 80 moves to bass swap', step() === at('bass-swap'));
inputs['eq-b-low'] = 0;
check('half a swap gives the other half as the hint', /take Deck A LOW out/.test(hint(step(), snap())));
inputs['eq-a-low'] = -24;
check('full swap moves to let A go', step() === at('out-a'));
inputs.crossfader = 100;
check('crossfader to B finishes the lesson', step() === LESSON.length);
inputs.crossfader = 50; inputs['vol-b'] = 0;
check('a passed step stays passed when a fader moves back', step() === LESSON.length);

// No BPM on a song: the tempo step does not block the lesson.
const d2 = [];
const noBpm = { A: { ...deck(null), isLoaded: true, isPlaying: true }, B: { ...deck(null), isLoaded: true } };
const s2 = snapshot(noBpm, { getElementById: (id) => ({ value: { 'vol-b': '0', 'eq-b-low': '-24' }[id] ?? '50' }) });
check('no BPM skips straight past the tempo step', nextStep(d2, s2) === at('start-b'));
check('no BPM hint says tap or match by ear', /match by ear/.test(hint(at('match-tempo'), s2)));

// Missing inputs fall back to safe defaults, no throw.
const s3 = snapshot({}, { getElementById: () => null });
check('empty page gives a snapshot with defaults', s3.vol.A === 80 && s3.xf === 50 && s3.A.loaded === false);

// Constructing with no DOM does nothing and does not throw.
let ok = true; try { new LearnMode({}); } catch { ok = false; }
check('LearnMode builds nothing when there is no document', ok);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
