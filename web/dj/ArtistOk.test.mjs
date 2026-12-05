// Artist OK gate: nothing plays without the artist's OK.   node web/dj/ArtistOk.test.mjs
import { ARTIST_OK, HOLDING, okIds, artistOkTrack, onlyArtistOk } from './ArtistOk.js';
import { tracksFrom, DjMixz } from './DjMixz.js';
import { streamCard } from './StreamView.js';
import { HOUSE_SET } from './ZaoCrate.js';

let passed = 0, failed = 0;
const check = (name, cond) => { if (cond) { passed++; console.log('  ok  ', name); } else { failed++; console.log('  FAIL', name); } };
console.log('ArtistOk');

const tr = (id) => ({ id, title: 'T' + id, artist: 'A' + id, source: 'audius', streamUrl: 'x' });
const okRow = (id) => ({ id, artist: 'A', title: 'T', okBy: 'IMan', okOn: '2026-12-06' });

check('shipped list is empty: 0 artist OKs on file', Array.isArray(ARTIST_OK) && ARTIST_OK.length === 0);
check('no OK: no track is OK', !artistOkTrack(tr('W0V7J0')) && onlyArtistOk([tr('W0V7J0')]).length === 0);
check('every HOUSE set song is off while the list is empty', HOUSE_SET.tracks.every((s) => !artistOkTrack(s)));
check('an OK row lets its track through, others stay out', onlyArtistOk([tr('a'), tr('b')], [okRow('a')]).map((t) => t.id).join() === 'a');
check('ids compare as text (number vs string)', artistOkTrack({ id: 7 }, [okRow('7')]));
check('a row with no okBy or no okOn does not count', okIds([{ id: 'a', okOn: 'x' }, { id: 'b', okBy: 'x' }, { id: 'c' }]).size === 0);
check('bad input never throws: empty answers', onlyArtistOk(null, null).length === 0 && !artistOkTrack(null) && !artistOkTrack({}) && okIds(undefined, undefined) !== null);

// The set builder pool: tracksFrom
const lib = { zaoTracks: [tr('a'), tr('b')], houseTracks: [tr('h1')], jangoTracks: [tr('j1')], wavewarzTracks: [tr('w1')], tracks: [tr('l1')], _displayedTracks: [tr('v1')] };
const sources = ['zao', 'house', 'jango', 'wavewarz', 'local', 'view', 'songchainn', 'battles'];
check('default gate: every source pool is empty while nobody has OK\'d', sources.every((s) => tracksFrom(lib, s).length === 0));
check('with an OK list, only OK\'d songs reach the pool', tracksFrom(lib, 'zao', '', (t) => artistOkTrack(t, [okRow('a')])).map((t) => t.id).join() === 'a');

// Holding state: no OK'd songs, the desk and the stream both hold, nothing throws
const fake = { library: lib, harmonic: null, trackAnalyzer: null };
const m = Object.create(DjMixz.prototype);
Object.assign(m, { dj: fake, scArtist: [], _bpm: {}, recipe: [], workflows: [], _preloadFirst() {}, _renderPlan() {} });
let threw = false; let plan;
try { plan = m.build('zao', 'journey', 30); } catch (e) { threw = true; console.log(e); }
check('build with no OK\'d songs does not crash and plans nothing', !threw && Array.isArray(plan) && plan.length === 0);
check('build marks the desk as holding', m.holding === true);
check('start refuses with a clear line, never throws', (() => { let said = ''; m._say = (x) => { said = x; }; fake.flowMode = { enabled: false }; return m.start() === false && /artist OK/.test(said); })());
const card = streamCard({ live_deck: null, mixz: { holding: true } });
check('the stream shows the holding card, not a blank', card.on === false && card.title === HOLDING.title && card.artist === HOLDING.artist);
check('not holding: the old "Back in a moment" card', streamCard({ live_deck: null, mixz: {} }).artist === 'Back in a moment');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
