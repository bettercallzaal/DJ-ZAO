// What the DJ ZAO agent learns from the picks a DJ takes or passes.
//   node agent/taste.test.mjs

let failed = 0, passed = 0;
const check = (label, cond) => { cond ? passed++ : failed++; console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}`); };

const { learn, readTaste, writeTaste, scoreOf, takenOf, sameSong, MAX, MIN } = await import('./taste.mjs');
const { rank, rulesPick, unsafeWhy } = await import('./pick.mjs');
const { DjZaoAgent } = await import('./dj-zao-agent.mjs');

console.log('Learning');
let t = learn(new Map(), 'IMan Afrikah', true);
check('a taken pick counts for its artist, however the name is typed', scoreOf(t, ' iman  AFRIKAH ') === 1 && takenOf(t, 'IMan Afrikah') === 1);
check('a passed pick counts for less', scoreOf(learn(new Map(), 'X', false), 'X') === -0.25);
let many = new Map(); for (let i = 0; i < 50; i++) many = learn(learn(many, 'Up', true), 'Down', false);
check('scores stay inside their limits', scoreOf(many, 'Up') === MAX && scoreOf(many, 'Down') === MIN);
check('an unknown artist is 0, and no artist is never learned', scoreOf(t, 'New') === 0 && learn(t, '', true) === t);

console.log('The saved file');
check('it reads back the same', scoreOf(readTaste(JSON.parse(JSON.stringify(writeTaste(many)))), 'Up') === MAX);
check('junk is dropped', readTaste(null).size === 0 && readTaste([1]).size === 0 && readTaste({ a: { score: 'x', taken: 1 }, b: { score: 1, taken: -1 }, c: null }).size === 0);
check('a score edited past the limit is cut', scoreOf(readTaste({ a: { score: 99, taken: 2 } }), 'a') === MAX);

console.log('Ranking');
const onAir = { title: 'Now', artist: 'N', bpm: 120, key: '8A' };
const set = [
    { id: 'a', title: 'A', artist: 'Closest', bpm: 121, key: '8A' },
    { id: 'b', title: 'B', artist: 'Liked', bpm: 122, key: '8A' },
    { id: 'c', title: 'C', artist: 'Liked', bpm: 120, key: '3B' },
    { id: 'd', title: 'D', artist: 'Liked', bpm: 140, key: '8A' },
];
const liked = learn(learn(new Map(), 'Liked', true), 'Liked', true);
const ids = (taste) => rank(set, onAir, taste).map((r) => r.t.id).join('');
check('with nothing learned the order is the old one', ids(new Map()) === 'abdc' && ids(null) === 'abdc');
check('between songs that mix as well, the liked artist goes first', ids(liked) === 'badc');
check('a liked artist never beats a better key or a much closer tempo', ids(liked).endsWith('dc'));
check('the reason says so, in plain text', rulesPick(set, onAir, liked).why === 'same key, +2 BPM, you took 2 from this artist' && !unsafeWhy(rulesPick(set, onAir, liked).why));
check('a passed artist drops behind a new one', rank([{ ...set[0], artist: 'Old' }, { ...set[1], artist: 'New' }], onAir, learn(new Map(), 'Old', false))[0].t.id === 'b');

console.log('In a show');
let saved = null;
const agent = new DjZaoAgent({ key: `mza1.${'a'.repeat(32)}`, connect: () => {}, saveTaste: (x) => { saved = x; } });
agent.send = async () => {};
const air = (song) => agent.onMessage({ t: 'ev', ev: { type: 'track.changed', data: song } });
await air(onAir);
await agent.onTracks(set);
check('a pick the desk has not accepted teaches nothing', agent.offered?.song.id === 'a' && (await air({ title: 'Z', artist: 'Z', bpm: 120, key: '8A' }), saved === null));
await agent.onTracks(set); await agent.onMessage({ t: 'pick', status: 'waiting' });
await air({ title: 'Z', artist: 'Z', bpm: 120, key: '8A' });
check('the same song announced twice is not a pass', saved === null);
await air({ title: 'A', artist: 'Closest', bpm: 121, key: '8A' });
check('the pick came on air: taken and saved', saved?.closest?.score === 1 && saved.closest.taken === 1);
await agent.onTracks([set[1]]); await agent.onMessage({ t: 'pick', status: 'waiting' });
await air({ title: 'Other', artist: 'Other', bpm: 121, key: '8A' });
check('another song came on: passed', saved.liked.score === -0.25 && saved.liked.taken === 0);
await agent.onTracks(set); await agent.onMessage({ t: 'pick', status: 'refused', reason: 'too fast' });
check('a refused pick teaches nothing', agent.offered === null);
agent.saveTaste = () => { throw new Error('disk full'); };
await agent.onTracks([set[0]]); await agent.onMessage({ t: 'pick', status: 'waiting' });
let threw = false; try { await air({ title: 'More', artist: 'More', bpm: 120, key: '8A' }); } catch (e) { threw = true; }
check('a file that cannot be saved never stops the show', !threw);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
