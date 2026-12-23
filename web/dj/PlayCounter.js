// PlayCounter.js — every SONGCHAINN song played here counts as a stream for its artist
//
// IMan, 14 Dec 2026: a play counts everywhere, always. Once 30 seconds of a SongChainn song have
// been heard (the same bar as songchainn.com), the player reports it to SONGCHAINN, which adds
// one stream. The desk reports the deck on air, so a set played to a room or a stream is one play.
// A song playing from this PC's disk counts too. With no internet the plays wait in this browser
// (up to a week) and go out later.
//
// songId, Heard and PlayQueue are pure and run under node: see PlayCounter.test.mjs.

import { onAirDeck } from './NowPlaying.js';

export const PLAY_URL = 'https://www.songchainn.com/feed/play';
export const PLAY_SECONDS = 30;
const KEY = 'songchainn_plays_waiting';
const WEEK = 7 * 24 * 3600 * 1000;

// The SONGCHAINN id of a track, or null when it is not a SONGCHAINN song. Mix links carry
// the id without its dashes.
export function songId(id, source = '') {
    const raw = String(id ?? '');
    if (!raw.startsWith('songchainn:') && source !== 'songchainn') return null;
    const bare = raw.replace(/^songchainn:/, '');
    const m = /^([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})$/i.exec(bare);
    return (m ? m.slice(1).join('-') : bare) || null;
}

// Adds up the seconds one song has really been heard. tick() returns true once per play. Playing
// it again from the start is a new play, which needs its own 30 seconds.
export class Heard {
    constructor() { this.song = null; this.reset(); }
    reset() { this.seconds = 0; this.counted = false; this.at = 0; }
    tick(song, playing, position, now) {
        if (song !== this.song) { this.song = song; this.reset(); }
        const step = this.at ? Math.min((now - this.at) / 1000, 5) : 0; // a sleeping PC hears nothing
        this.at = playing ? now : 0;
        if (!song || !playing) return false;
        if (this.counted && position < 5) { this.seconds = 0; this.counted = false; }
        this.seconds += step;
        if (this.counted || this.seconds < PLAY_SECONDS) return false;
        this.counted = true;
        return true;
    }
}

// Plays waiting to be sent. A play leaves the list only when SONGCHAINN has answered for it.
export class PlayQueue {
    constructor({ player, store = globalThis.localStorage, fetchFn = (...a) => fetch(...a), now = () => Date.now() }) {
        Object.assign(this, { player, store, fetchFn, now });
        this.list = [];
        try { this.list = JSON.parse(store.getItem(KEY) || '[]'); } catch (e) { /* nothing kept */ }
    }
    save() { try { this.store.setItem(KEY, JSON.stringify(this.list.slice(-1000))); } catch (e) { /* kept in memory */ } }
    add(song) {
        this.list.push({ song, at: this.now() });
        this.save();
        return this.send();
    }
    async send() {
        if (this.sending) return;
        this.sending = true;
        try {
            while (this.list.length) {
                const p = this.list[0];
                if (this.now() - p.at < WEEK) {
                    // text/plain: no preflight, so it also leaves from a local page
                    const r = await this.fetchFn(PLAY_URL, { method: 'POST', keepalive: true, body: JSON.stringify({ ...p, player: this.player }) });
                    if (r.status >= 500 || r.status === 429) break;
                }
                this.list.shift();
                this.save();
            }
        } catch (e) { /* no internet: try again later */ } finally { this.sending = false; }
    }
}

const playerName = () => (['127.0.0.1', 'localhost'].includes(location.hostname) ? 'mixz local' : 'dj zao');

function startQueue() {
    const queue = new PlayQueue({ player: playerName() });
    queue.send();
    addEventListener('online', () => queue.send());
    setInterval(() => queue.send(), 60000);
    return queue;
}

// The desk: whichever deck the room hears.
export class PlayCounter {
    constructor(dj) {
        const queue = startQueue();
        const heard = { A: new Heard(), B: new Heard() };
        setInterval(() => {
            const live = onAirDeck(dj);
            for (const id of ['A', 'B']) {
                const deck = dj.decks?.[id];
                const song = songId(deck?.metadata?._sourceId ?? deck?.metadata?.metadata?.id, deck?.metadata?._source);
                if (heard[id].tick(song, live === id, deck?.getCurrentTime?.() ?? 0, Date.now())) queue.add(song);
            }
        }, 1000);
    }
}

// A page with one <audio> element, like a shared mix. track() gives what it is playing.
export function countAudio(audio, track) {
    const queue = startQueue();
    const heard = new Heard();
    setInterval(() => {
        const t = track();
        const song = t && songId(t.id, t.src ?? t.source);
        if (heard.tick(song, !audio.paused && !audio.ended, audio.currentTime, Date.now())) queue.add(song);
    }, 1000);
}
