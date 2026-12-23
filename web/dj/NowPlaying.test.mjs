// node web/dj/NowPlaying.test.mjs
import { cleanTitle, liveDeck, deckLevels, onAirDeck, songPage, audiusPage } from './NowPlaying.js';

let failed = 0, passed = 0;
const check = (label, cond) => { cond ? passed++ : failed++; console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}`); };

console.log('NowPlaying');
check('the artist prefix comes off the title', cleanTitle('IMan Afrikah - RUDE BOY', 'IMan Afrikah') === 'RUDE BOY');
check('any dash, colon or bar after the artist counts', cleanTitle('IMan Afrikah – Rude Boy', 'iman afrikah') === 'Rude Boy' && cleanTitle('IMan Afrikah: Rude Boy', 'IMan Afrikah') === 'Rude Boy' && cleanTitle('IMan Afrikah | Rude Boy', 'IMan Afrikah') === 'Rude Boy');
check('a title that only mentions the artist elsewhere is left alone', cleanTitle('Rude Boy (IMan Afrikah remix)', 'IMan Afrikah') === 'Rude Boy (IMan Afrikah remix)');
check('an artist with regex characters is safe', cleanTitle('C3DDC3SSION (feat. X) - Jewellry', 'C3DDC3SSION (feat. X)') === 'Jewellry');
check('local file names lose the ending and underscores', cleanTitle('my_new_track.mp3') === 'my new track');
check('never empty', cleanTitle('IMan Afrikah - ', 'IMan Afrikah') === 'IMan Afrikah -' && cleanTitle('', '') === 'Untitled' && cleanTitle(null) === 'Untitled');

check('the playing deck is live', liveDeck({ A: { isPlaying: true }, B: { isPlaying: false } }, 1) === 'A' && liveDeck({ A: { isPlaying: false }, B: { isPlaying: true } }, 0) === 'B');
check('both playing: the crossfader decides', liveDeck({ A: { isPlaying: true }, B: { isPlaying: true } }, 0.2) === 'A' && liveDeck({ A: { isPlaying: true }, B: { isPlaying: true } }, 0.8) === 'B');
const both = { A: { isPlaying: true }, B: { isPlaying: true } };
check('both playing: the louder deck is live, whatever xf says', liveDeck(both, 0.5, { A: 0.05, B: 0.98 }) === 'B' && liveDeck(both, 0.9, { A: 1, B: 0 }) === 'A');
check('both playing, levels equal or missing: xf decides', liveDeck(both, 0.8, { A: 0.7, B: 0.7 }) === 'B' && liveDeck(both, 0.2, { A: null, B: 1 }) === 'A');
const g = (v) => ({ gain: { value: v } });
const router = { _lastCrossfadePosition: 0.5, channels: { A: { channelGain: g(0.8), crossfadeGain: g(0) }, B: { channelGain: g(0.8), crossfadeGain: g(1) } } };
check('deck levels: channel fader times crossfade gain', JSON.stringify(deckLevels(router)) === JSON.stringify({ A: 0, B: 0.8 }) && deckLevels(null).A === null);
check('auto mix done, xf left at 0.5: the new song is on air', onAirDeck({ decks: both, audioRouter: router }) === 'B');
check('nothing playing: nothing is live', liveDeck({ A: {}, B: {} }, 0.5) === null && liveDeck(null) === null);

check('an Audius song links to its page', songPage({ source: 'audius', permalink: '/imanafrikah/rude-boy' }) === 'https://audius.co/imanafrikah/rude-boy');
check('a SongChainn song links to SongChainn', songPage({ id: 'songchainn:94e4', _source: 'songchainn' }) === 'https://songchainn.com' && songPage({ id: 'songchainn:94e4' }) === 'https://songchainn.com');
check('a local file has no page', songPage({ id: 'x', source: 'local' }) === null && songPage(null) === null);

// An Audius permalink can only make a link on audius.co
check('audius: a normal permalink is the song page, as is', audiusPage('/c3/jewellry') === 'https://audius.co/c3/jewellry' && songPage({ source: 'audius', permalink: '/c3/jewellry' }) === 'https://audius.co/c3/jewellry');
check('audius: a permalink that would point at another host gives no link', audiusPage('@other.example/x') === null && audiusPage('.other.example/x') === null && songPage({ source: 'audius', permalink: '@other.example/x' }) === null);
check('audius: no leading slash, or not a string, gives no link', audiusPage('c3/jewellry') === null && audiusPage(null) === null && audiusPage(42) === null);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
