// node web/dj/PlayCounter.test.mjs
import { songId, Heard, PlayQueue, PLAY_URL } from './PlayCounter.js';

let failed = 0, passed = 0;
const check = (label, cond) => { cond ? passed++ : failed++; console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}`); };

console.log('PlayCounter');
check('a deck id and a mix link id name the same song', songId('songchainn:0a1b2c3d-1111-2222-3333-444455556666') === '0a1b2c3d-1111-2222-3333-444455556666'
    && songId('0a1b2c3d111122223333444455556666', 'songchainn') === '0a1b2c3d-1111-2222-3333-444455556666' && songId('songchainn:7') === '7');
check('songs from anywhere else are not reported', songId('abc', 'audius') === null && songId('local:x') === null && songId(null) === null);

let now = 1e12;
const run = (h, song, seconds, from = 0, playing = true) => { let n = 0; for (let i = 0; i <= seconds; i++) { if (h.tick(song, playing, from + i, now)) n++; now += 1000; } return n; };
let h = new Heard();
check('29 seconds is not a play, 30 is, once', run(h, 'a', 29) === 0 && run(h, 'a', 200, 30) === 1);
check('the same song from the start again is another play', run(h, 'a', 40) === 1);
check('a different song starts its own count', run(h, 'b', 20) === 0 && run(h, 'c', 20) === 0);
h = new Heard();
check('a pause does not add time', run(h, 'a', 20) === 0 && run(h, 'a', 100, 20, false) === 0 && run(h, 'a', 5, 20) === 0);
h = new Heard(); h.tick('a', true, 0, now);
check('a PC that slept does not count the sleep', h.tick('a', true, 0.5, now + 3600000) === false);

const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };
const store = mem(), sent = [];
let status = 0;
const fetchFn = async (url, o) => { if (!status) throw new Error('offline'); sent.push([url, JSON.parse(o.body)]); return { status }; };
const q = () => new PlayQueue({ player: 'mixz local', store, fetchFn, now: () => now });
await q().add('a');
check('offline, the play is kept', sent.length === 0 && q().list.length === 1);
status = 503; await q().send();
check('a server error keeps it too', q().list.length === 1);
status = 200; sent.length = 0; await q().send();
check('back online it goes out once, with its time and player', sent.length === 1 && sent[0][0] === PLAY_URL && sent[0][1].song === 'a' && sent[0][1].player === 'mixz local' && sent[0][1].at === now && q().list.length === 0);
status = 404; await q().add('gone');
check('a song SONGCHAINN does not know is dropped, not retried', q().list.length === 0);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
