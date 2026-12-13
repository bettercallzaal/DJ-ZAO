// ArtistOk.js - the list of songs whose artist has said OK to streaming on DJ ZAO.
//
// ORD-1743 (Zaal): a song with no artist OK stays off the public stream. Nothing plays on DJ ZAO's
// sets, requests or replay page unless it is on ARTIST_OK below. The list started EMPTY on purpose:
// 0 of 50 tracks had a confirmed OK (iman-desk PR 246); 12 Dec: IMan OK'd his own 4. While it is empty the stream shows
// a holding card (StreamView.js) and never crashes.
//
// To add an OK'd song, add one line to ARTIST_OK, in a PR:
//   { id: 'W0V7J0', artist: 'r3plic4nt', title: 'SEVER', okBy: 'IMan', okOn: '2026-12-06' }
// id     - the Audius track id (the id in HOUSE_SET and the launch mix), 'songchainn:<id>', or
//          'local:<path>' for a local file (its json path, or a dragged-in file's name)
// okBy   - who confirmed it with the artist; okOn - the date. Both are required, so a line with
//          no named confirmer does not count.
// Remove the line to take a song off air again. OFF_AIR in ZaoCrate.js still wins over this list.

import { ROSTER_OK } from './ArtistOkRoster.js';

export const ARTIST_OK = [
    // IMan Afrikah's own songs: he is the artist and said OK himself (12 Dec 2026).
    { id: 'GxGqMOx', artist: 'IMan Afrikah', title: 'COC V2', okBy: 'IMan', okOn: '2026-12-12' },
    { id: 'mOdAE2', artist: 'IMan Afrikah', title: 'BetterCallZaal', okBy: 'IMan', okOn: '2026-12-12' },
    { id: '2AYk2X0', artist: 'IMan Afrikah', title: 'OHNAHJI', okBy: 'IMan', okOn: '2026-12-12' },
    { id: 'QZlgPd3', artist: 'IMan Afrikah', title: 'C.O.C SONG', okBy: 'IMan', okOn: '2026-12-12' },
    // The SONGCHAINN roster: IMan manages these artists and gave the OK for them (13 Dec 2026).
    ...ROSTER_OK,
];

export const HOLDING = { title: 'DJ ZAO', artist: 'Waiting on artist OKs', note: 'No song plays until its artist has said OK.' };

const okLine = (o) => !!o && o.id != null && String(o.id).trim() !== '' && !!String(o.okBy || '').trim() && !!String(o.okOn || '').trim();

// The set of ids that are OK'd. Lines without an id, a confirmer or a date are ignored.
export const okIds = (list = ARTIST_OK) => new Set((Array.isArray(list) ? list : []).filter(okLine).map((o) => String(o.id)));

// A file on this machine or the site is OK'd by its path only, as 'local:<path>' (the id inside its json is never trusted).
export const localId = (path) => 'local:' + String(path || '');

// True when the track's artist has OK'd it. Default false: an unknown track is not OK'd.
export function artistOkTrack(t, list = ARTIST_OK) {
    if (!t || t.id == null) return false;
    return okIds(list).has(String(t.id));
}

// Only the OK'd tracks, in their own order. Never throws: bad input gives an empty list.
export function onlyArtistOk(tracks, list = ARTIST_OK) {
    const ids = okIds(list);
    return (Array.isArray(tracks) ? tracks : []).filter((t) => t && t.id != null && ids.has(String(t.id)));
}
