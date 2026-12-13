// Artist OK gate: nothing plays without the artist's OK.   node web/dj/ArtistOk.test.mjs
import { ARTIST_OK, HOLDING, okIds, artistOkTrack, onlyArtistOk } from './ArtistOk.js';
import { tracksFrom, DjMixz } from './DjMixz.js';
import { streamCard } from './StreamView.js';
import { HOUSE_SET, offAirTrack } from './ZaoCrate.js';
import { isVerified, isBlocked } from './SongChainn.js';
import { Deck } from './Deck.js';
import { DragDrop } from './DragDrop.js';
import { Library } from './Library.js';
import { Setlist } from './Setlist.js';
import { RemoteHost, applyCommand } from './RemoteLink.js';
import { RequestQueue } from './RequestLine.js';

let passed = 0, failed = 0;
const check = (name, cond) => { if (cond) { passed++; console.log('  ok  ', name); } else { failed++; console.log('  FAIL', name); } };
console.log('ArtistOk');

const tr = (id) => ({ id, title: 'T' + id, artist: 'A' + id, source: 'audius', streamUrl: 'x' });
const okRow = (id) => ({ id, artist: 'A', title: 'T', okBy: 'IMan', okOn: '2026-12-06' });

check('every shipped OK names who confirmed it and when', Array.isArray(ARTIST_OK) && ARTIST_OK.every((o) => o.id && o.okBy && /^\d{4}-\d{2}-\d{2}$/.test(o.okOn)));
check('shipped OKs: only roster artists, all OK\'d by IMan, no id twice', ARTIST_OK.length > 4 && ARTIST_OK.every((o) => isVerified(o.artist) && !isBlocked(o.artist) && o.okBy === 'IMan') && okIds().size === ARTIST_OK.length);
check('shipped OKs: nothing off air, and no NDA or N3M3SIS song', ARTIST_OK.every((o) => !offAirTrack(o) && !/\bnda\b|n3m|nemesis/i.test(o.artist + ' ' + o.title)));
check('no OK: no track is OK', !artistOkTrack(tr('W0V7J0')) && onlyArtistOk([tr('W0V7J0')]).length === 0);
check('HOUSE set songs stay off unless the artist is on the roster', HOUSE_SET.tracks.every((s) => !artistOkTrack(s) || isVerified(s.artist)));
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

// Every load path ends at a deck: the deck itself refuses a song with no artist OK (ORD-1743 choke point)
const mkDeck = () => {
    const d = Object.create(Deck.prototype);
    Object.assign(d, { id: 'A', loaded: [], wavesurfer: { load(u) { d.loaded.push(u); } }, _resetState() {}, _updateDeckUI() {}, getMediaElement: () => null, refused: [], onRefused: (_d, why) => d.refused.push(why) });
    return d;
};
const json = (id) => ({ metadata: { title: 'Local', artist: 'DJ', id }, licence: { artist: 'DJ', uses: { stream: true, dj: true, radio: true }, terms: 'https://x' }, audio_files: { mp3: 'a.mp3' } });
globalThis.fetch = async (u) => ({ json: async () => json(String(u).includes('claim') ? 'AUD1' : String(u).includes('okfile') ? 'okfile' : undefined) });
const direct = { id: 'AUD1', title: 'S', artist: 'A', source: 'audius', streamUrl: 'https://x/s' };
{
    const d = mkDeck();
    check('deck.loadDirect refuses a song with no artist OK, with a short reason, no crash', d.loadDirect(direct.streamUrl, direct) === false && d.loaded.length === 0 && d.refused[0] === 'needs artist OK');
    ARTIST_OK.push({ id: 'AUD1', okBy: 'test', okOn: '2026-12-05' });
    check("deck.loadDirect still loads an OK'd song", mkDeck().loadDirect(direct.streamUrl, direct) !== false);
    const d2 = mkDeck();
    check('deck.loadTrack (player.js, Setlist, FlowMode, MIDI) refuses a local file with no OK', (await d2.loadTrack('data/nofile.json')) === false && d2.loaded.length === 0 && d2.refused[0] === 'needs artist OK');
    ARTIST_OK.push({ id: 'local:data/okfile.json', okBy: 'test', okOn: '2026-12-05' });
    // a json that CLAIMS an OK'd Audius id, but whose path is not OK'd, is still refused
    ARTIST_OK.push({ id: 'AUD1', okBy: 'test', okOn: '2026-12-05' });
    const dc = mkDeck();
    check("deck.loadTrack: a local json that declares an OK'd Audius id is still refused (local files key by path only)", (await dc.loadTrack('data/claim.json')) === false && dc.loaded.length === 0 && dc.refused[0] === 'needs artist OK');
    const dm = mkDeck();
    ARTIST_OK.push({ id: 'okfile', okBy: 'test', okOn: '2026-12-05' });
    check("deck.loadTrack: a bare 'okfile' id (no local: prefix) does not OK the file either", (await dm.loadTrack('data/okfile-bare.json')) === false);
    ARTIST_OK.push({ id: 'local:data/okfile.json', okBy: 'test', okOn: '2026-12-05' });
    const d3 = mkDeck();
    check("deck.loadTrack still loads an OK'd local file", (await d3.loadTrack('data/okfile.json')) === true && d3.loaded.length === 1);
}
{ // DragDrop: a file the DJ drags in
    ARTIST_OK.length = 0;
    const d = mkDeck(); const toasts = [];
    const dd = Object.create(DragDrop.prototype);
    Object.assign(dd, { decks: { A: d }, router: { ctx: { state: 'running', sampleRate: 48000 }, resume() {} }, _showToast: (m, t) => toasts.push(t), _addToRecentTracks() {} });
    d._updateDeckUI = () => {}; d._refuse = Deck.prototype._refuse;
    const file = { name: 'Some Artist - Song.mp3', size: 10, type: 'audio/mpeg' };
    let r1; try { r1 = await dd._loadFile('A', file, 'blob:x'); } catch (e) { r1 = 'threw ' + e.message; }
    check("DragDrop: a dragged-in file with no artist OK is refused, with a note, never loaded", r1 === false && d.loaded.length === 0 && d.refused[0] === 'needs artist OK' && toasts.includes('error'));
    ARTIST_OK.push({ id: 'local:Some Artist - Song.mp3', okBy: 'test', okOn: '2026-12-05' });
    globalThis.URL = globalThis.URL; globalThis.window = globalThis.window || {};
    let r2; try { r2 = await dd._loadFile('A', file, 'blob:x'); } catch (e) { r2 = 'threw ' + e.message; }
    check("DragDrop: an OK'd dragged-in file loads", r2 !== false && d.loaded.length === 1);
}
{ // Library.loadToDeck: the UI, MIDI and phone load route
    ARTIST_OK.length = 0;
    const d = mkDeck(); const lib = { onLoadDirect: (id, url, meta) => d.loadDirect(url, meta) };
    Library.prototype.loadToDeck.call(lib, direct, 'A');
    check("Library.loadToDeck of a non-OK'd Audius song never reaches the deck", d.loaded.length === 0);
    ARTIST_OK.push({ id: 'AUD1', okBy: 'test', okOn: '2026-12-05' });
    Library.prototype.loadToDeck.call(lib, direct, 'A');
    check("Library.loadToDeck of an OK'd song loads", d.loaded.length === 1);
}
{ // Setlist.loadNext (Setlist.js:112, :814, :824 all call this.loadTrack)
    ARTIST_OK.length = 0;
    const d = mkDeck(); const s = Object.create(Setlist.prototype);
    Object.assign(s, { queue: [{ dataFile: 'data/nofile.json', title: 'x' }], loadTrack: (id, f) => d.loadTrack(f), logPlay() {}, _renderQueue() {} });
    s.loadNext('A'); await new Promise((r) => setTimeout(r, 5));
    check("Setlist load of a non-OK'd file never reaches the deck", d.loaded.length === 0);
    ARTIST_OK.push({ id: 'local:data/okfile.json', okBy: 'test', okOn: '2026-12-05' });
    s.queue = [{ dataFile: 'data/okfile.json', title: 'x' }]; s.loadNext('A'); await new Promise((r) => setTimeout(r, 5));
    check("Setlist load of an OK'd file loads", d.loaded.length === 1);
}
{ // RemoteLink: phone load, phone request, chat !sr and !sr <link>
    ARTIST_OK.length = 0;
    const trk = { id: 'REQ1', title: 'Song', artist: 'Art', source: 'audius', streamUrl: 'https://x/r' };
    const loads = []; const said = [];
    const host = { _tracks: new Map([['REQ1', trk]]), trackById(id) { return this._tracks.get(id) || null; }, requests: new RequestQueue(), relay: { send: (m) => said.push(m) }, _renderRequests() {}, _announce() {}, _tell() {},
        dj: { library: { zaoTracks: [trk], tracks: [], battleTracks: [], loadToDeck: (t) => loads.push(t.id) }, audius: { resolveTrack: async () => trk } } };
    for (const k of ['_chatFull', '_chatAdd', '_chatLink']) host[k] = RemoteHost.prototype[k];
    check("phone load of a non-OK'd song is refused", applyCommand(host.dj, { a: 'load', id: 'REQ1', d: 'A' }, host) === 'load-refused' && loads.length === 0);
    RemoteHost.prototype._request.call(host, { device: 'p1' }, { id: 'REQ1', name: 'n' });
    check("phone request of a non-OK'd song is never queued", host.requests.items.length === 0 && /artist OK/.test(said.at(-1)?.say || ''));
    check("chat !sr by name for a non-OK'd song is never queued", !RemoteHost.prototype.chatRequest.call(host, { platform: 'twitch', user: 'Ana', query: 'song' }).ok && host.requests.items.length === 0);
    const viaLink = await RemoteHost.prototype.chatRequest.call(host, { platform: 'twitch', user: 'Bo', query: 'https://audius.co/art/song-1234' });
    check("chat !sr <audius link> for a non-OK'd song is never queued", viaLink.ok === false && host.requests.items.length === 0);
    ARTIST_OK.push({ id: 'REQ1', okBy: 'test', okOn: '2026-12-05' });
    check("phone load of an OK'd song loads", applyCommand(host.dj, { a: 'load', id: 'REQ1', d: 'A' }, host) === 'load' && loads.length === 1);
    RemoteHost.prototype._request.call(host, { device: 'p1' }, { id: 'REQ1', name: 'n' });
    check("phone request of an OK'd song is queued", host.requests.items.length === 1);
    const viaLink2 = await RemoteHost.prototype.chatRequest.call(host, { platform: 'twitch', user: 'Cy', query: 'https://audius.co/art/song-1234' });
    check("chat !sr <audius link> for an OK'd song is queued", viaLink2.ok === true);
}
ARTIST_OK.length = 0; // the shipped list is empty again for anything after this

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
