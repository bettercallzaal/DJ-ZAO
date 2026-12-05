// StreamView.js — zaomixz.vercel.app/stream: the desk as a pure display for the stream
//
// Zaal, 25 Oct: "one page streaming but a bunch of sub pages for all these other fun things. So
// stream page is just display." The music still plays in this tab (so a tab share to Restream
// carries the sound), but every control is covered by a full-screen show: the song on air, the
// artist, the cover, progress, what is next, and bars that move with the master output.
// Control it from /admin (the phone remote, opened on any screen). Press A here to show the
// admin link and code; press A again to hide it. Nothing on the stream ever asks to be clicked.

import { snapshot } from './RemoteLink.js';
import { onAirDeck } from './NowPlaying.js';
import { esc } from './Html.js';
import { roomSlug } from './LiveMix.js';
import { lobbyLabel } from './Lobbies.js';
import { startHost } from './LiveStream.js';
import { HOLDING } from './ArtistOk.js';

export const isStreamView = (loc = typeof location !== 'undefined' ? location : null) =>
    !!loc && (/^\/stream(?:\/[^/]+)?\/?$/.test(loc.pathname) || new URLSearchParams(loc.search).get('view') === 'stream');
// Whether the page was opened as /stream (a fresh stream tab) or turned into it from the desk.
const isStreamViewAtLoad = typeof location !== 'undefined' && isStreamView();

// /stream/<lobby> (Zaal, 5 Nov: "zaomixz.com/stream/zaal will be mine"): the stream tab claims that
// lobby (LiveMix.js), so the lobby's watch link, mix.html#lobby=<lobby>, follows this set.
// '' on plain /stream or a name that is not a lobby name.
export const streamRoom = (loc = typeof location !== 'undefined' ? location : null) => {
    const m = loc && /^\/stream\/([^/]+)\/?$/.exec(loc.pathname || '');
    if (!m) return '';
    try { return roomSlug(decodeURIComponent(m[1])); } catch { return ''; }
};

const fmt = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, '0')}`;

// What the stream shows, from the desk state: the deck on air, its song, the next one.
export function streamCard(state, art = null) {
    const live = state.live_deck;
    const d = live ? state[live] : null;
    const m = state.mixz || {};
    if (!d?.loaded) return { on: false, title: 'DJ ZAO', artist: m.holding ? HOLDING.artist : 'Back in a moment', progress: 0, time: '', next: '' };
    // Up next under the song (Zaal, 6 Nov: "the up next under the song playing now ... that could
    // change if ppl suggest things"): a request marked next wins, then DJ ZAO's pick, then the
    // song waiting on the other deck.
    const line = (t) => (t?.title ? `${t.title}${t.artist ? ' · ' + t.artist : ''}` : '');
    const req = (state.req?.up || []).find((r) => r.status === 'next');
    const other = state[live === 'A' ? 'B' : 'A'];
    const next = line(req) || (m.running ? line(m.next) : '') || (other?.loaded && !other.playing ? line(other) : '');
    return {
        on: true, deck: live, title: d.title || 'Untitled', artist: d.artist || '', art,
        progress: d.dur ? Math.min(1, d.time / d.dur) : 0, time: d.dur ? `${fmt(d.time)} / ${fmt(d.dur)}` : '',
        next, live: !!state.live,
    };
}

// The desk in another tab (Zaal, 5 Nov: "stream button doest work when im playing musci"): STREAM
// PAGE opens /stream in a new tab, which has its own empty decks, so it said "Back in a moment"
// while the desk tab played. The desk tab now tells same-site tabs what is on air every second; the
// stream tab shows that whenever its own decks are empty. Its own decks always win when loaded.
export const DESK_CHANNEL = 'mixz-desk';
export const MIRROR_TTL = 3000;
const ownOnAir = (state) => !!(state?.live_deck && state[state.live_deck]?.loaded);
export function pickState(own, mirror, now = Date.now(), ttl = MIRROR_TTL) {
    if (ownOnAir(own) || !mirror?.state || now - mirror.at > ttl || !ownOnAir(mirror.state)) return { state: own, art: null, mirrored: false };
    return { state: mirror.state, art: mirror.art || null, mirrored: true };
}

// The request line on the display (Zaal, 5 Nov: "show it aswell like a queue on screen would be
// cool"): the songs waiting, in the order they will come, from the board in the desk state.
// Song, artist and the name the caller gave, nothing else: no note, no phone, no link.
export const QUEUE_MAX = 5;
export function upNext(board, max = QUEUE_MAX) {
    return (board?.up || []).slice(0, max).map((r) => ({
        title: String(r.title || 'Untitled').slice(0, 80), artist: String(r.artist || '').slice(0, 60),
        name: String(r.name || '').slice(0, 24), next: r.status === 'next',
    }));
}
export function upNextHtml(rows) {
    return rows.map((r) => `<li class="sv-queue-row${r.next ? ' next' : ''}"><b>${esc(r.title)}</b>${r.artist ? `<span>${esc(r.artist)}</span>` : ''}${r.name ? `<small>requested by ${esc(r.name)}</small>` : ''}</li>`).join('');
}

// Twitch chat on the display (Zaal, 27 Oct: "upgrade the twitch part ... so we can see the twitch
// chat in the display"). The channel: ?chat=name in the link, else the one last joined on the desk,
// else Zaal's. Read-only and anonymous, so the stream tab never needs a Twitch login.
export const CHAT_KEY = 'mixz-twitch-channel';
export const DEFAULT_CHAT = 'bettercallzaal';
export function chatChannel(loc, saved) {
    const clean = (s) => String(s || '').trim().toLowerCase().replace(/^#/, '').replace(/[^a-z0-9_]/g, '');
    const fromLink = loc ? new URLSearchParams(loc.search || '').get('chat') : null;
    if (fromLink !== null) return clean(fromLink);          // ?chat= (empty) turns the chat off
    return clean(saved) || DEFAULT_CHAT;
}

// The chat column keeps the newest lines only; each line leaves after a while so old talk fades out.
export const CHAT_MAX = 8;
export const CHAT_TTL = 90000;
export function chatLines(lines, msg, now = Date.now(), max = CHAT_MAX, ttl = CHAT_TTL) {
    const kept = lines.filter((l) => now - l.at < ttl);
    if (msg) kept.push({ user: msg.user, text: msg.text, color: msg.color || '', at: now });
    return kept.slice(-max);
}

export class StreamView {
    constructor(dj) {
        this.dj = dj;
        if (!isStreamView()) { moreMenu(); this._shareDesk(); this._inTabButton(); return; }
        this._enter();
    }

    // STREAM PAGE while music plays (Zaal, 6 Nov: "Audio isn't coming out on stream page ... we need
    // audio from it"): a new tab has its own silent decks, so turn THIS tab into the stream page
    // instead. The music never stops, and a tab share carries the sound. Back (or Esc) returns to
    // the desk. With nothing loaded, the button still opens a fresh /stream tab as before.
    _inTabButton() {
        const hook = () => {
            const btn = document.getElementById('stream-page-btn');
            if (!btn) return false;
            btn.addEventListener('click', (e) => {
                const on = ['A', 'B'].some((d) => this.dj.decks?.[d]?.isLoaded);
                if (!on || e.ctrlKey || e.metaKey || e.shiftKey) return;
                e.preventDefault();
                try { history.pushState({ mixzStream: 1 }, '', '/stream' + location.search); } catch (err) { /* file:// */ }
                this._enter();
            });
            addEventListener('popstate', () => { if (!isStreamView()) this._leave(); });
            addEventListener('keydown', (e) => { if (e.key === 'Escape' && this._inTab && document.body.classList.contains('stream-view')) history.back(); });
            return true;
        };
        if (!hook()) { let n = 0; const t = setInterval(() => { if (hook() || ++n > 40) clearInterval(t); }, 250); }
    }

    _leave() {
        document.body.classList.remove('stream-view', 'stream-admin');
        document.title = this._deskTitle || document.title;
    }

    _enter() {
        if (this._entered) { document.body.classList.add('stream-view'); return; }
        this._entered = true;
        this._inTab = !isStreamViewAtLoad;
        this._deskTitle = document.title;
        document.body.classList.add('stream-view');
        document.title = 'DJ ZAO · Live';
        this._build();
        this._tick = this._tick.bind(this);
        try {
            const ch = new BroadcastChannel(DESK_CHANNEL);
            ch.onmessage = (e) => { if (e.data?.state) this._mirror = { state: e.data.state, art: e.data.art || null, at: Date.now() }; };
        } catch (e) { /* no BroadcastChannel: the stream tab shows its own decks only */ }
        setInterval(() => this._card(), 500);
        requestAnimationFrame(this._tick);
        // /admin talks to this tab through the phone link: keep it on without anyone clicking PHONE
        setTimeout(() => { try { if (!this.dj.remote?.relay) this.dj.remote?.start?.(); } catch (e) { /* admin can still pair by code */ } }, 1500);
        this._startChat();
        this._claimRoom(streamRoom());
        this._goLive(streamRoom());
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'a' && e.key !== 'A') return;
            if (!document.body.classList.contains('stream-view')) return;   // back on the desk: A is the desk's again
            if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
            const on = document.body.classList.toggle('stream-admin');
            document.getElementById('remote-panel')?.classList.toggle('hidden', !on);
        });
    }

    // Desk tab: tell a /stream tab what is on air, once a second, only while a deck is loaded.
    _shareDesk() {
        let ch;
        try { ch = new BroadcastChannel(DESK_CHANNEL); } catch (e) { return; }
        setInterval(() => {
            try {
                const state = snapshot(this.dj);
                state.live_deck = state.live_deck || onAirDeck(this.dj);
                if (!ownOnAir(state)) return;
                ch.postMessage({ state, art: this.dj.decks?.[state.live_deck]?.metadata?.metadata?.artwork || null });
            } catch (e) { /* a missed beat is fine */ }
        }, 1000);
    }

    // One link per stream (Zaal, 6 Nov): the stream page sends the mix through LiveKit and shows its
    // own link, mixz.com/stream/<id>, on screen. Not set up yet (no LiveKit keys): nothing changes.
    async _goLive(lobby) {
        if (this._live) return;
        this._live = 'starting';
        let s = null;
        try { s = await startHost(this.dj, { lobby, name: lobby ? lobbyLabel(lobby) : 'DJ ZAO', getCard: () => this._lastCard || {} }); } catch (e) { s = null; }
        if (s?.busy) {
            this._live = null;
            const say = document.getElementById('sv-lobby-status');
            if (say) say.textContent = `Someone is already live in ${lobbyLabel(lobby)}. Pick another lobby, or wait for their set to end.`;
            return;
        }
        this._live = s;
        if (!s) return;
        const tag = document.getElementById('sv-link');
        if (tag) { tag.textContent = `${location.host}${s.link}`; tag.classList.remove('hidden'); }
        try { localStorage.setItem('mixz-last-stream', s.link); } catch (e) { /* private window */ }
    }

    // /stream/<lobby>: hold that lobby while this tab streams. The name shows on the display once
    // it is ours; why it was refused shows only to the host, under A (the admin overlay).
    async _claimRoom(room) {
        if (!room) return;
        const say = (t) => { const s = document.getElementById('sv-lobby-status'); if (s) s.textContent = t; };
        say(`Claiming ${lobbyLabel(room)}...`);
        let r = null;
        for (let i = 0; i < 3 && !r?.ok; i++) {
            if (i) await new Promise((ok) => setTimeout(ok, 15000));
            r = await this.dj.setlist?.claimLobby?.(room);
            if (r?.why === 'taken' || r?.why === 'name') break;   // waiting will not change these
        }
        if (r?.ok) {
            const tag = document.getElementById('sv-lobby');
            if (tag) { tag.textContent = lobbyLabel(room); tag.classList.remove('hidden'); }
            say(`Holding ${lobbyLabel(room)}. Watch link: ${r.link}`);
        } else {
            say(r?.why === 'taken'
                ? `${lobbyLabel(room)} is held by another host (played ${r.minutes} min ago). It frees up after 30 silent minutes.`
                : `Could not claim ${lobbyLabel(room)}. Check the internet and reload.`);
        }
    }

    _build() {
        const el = document.createElement('div');
        el.id = 'stream-view';
        el.innerHTML = `
            <div class="sv-bg" id="sv-bg"></div>
            <div class="sv-top"><span class="sv-logo">ZAO <b>MIXZ</b></span><span class="sv-lobby hidden" id="sv-lobby"></span><span class="sv-live" id="sv-live">LIVE</span></div>
            <div class="sv-link hidden" id="sv-link"></div>
            <div class="sv-lobby-status" id="sv-lobby-status"></div>
            <div class="sv-main">
                <div class="sv-art" id="sv-art"></div>
                <div class="sv-text">
                    <div class="sv-label">NOW PLAYING</div>
                    <div class="sv-title" id="sv-title">DJ ZAO</div>
                    <div class="sv-artist" id="sv-artist"></div>
                    <div class="sv-bar"><div class="sv-fill" id="sv-fill"></div></div>
                    <div class="sv-time" id="sv-time"></div>
                    <div class="sv-next" id="sv-next"></div>
                    <div class="sv-queue hidden" id="sv-queue">
                        <div class="sv-queue-head">UP NEXT <span>from the request line</span></div>
                        <ol class="sv-queue-list" id="sv-queue-list"></ol>
                    </div>
                </div>
            </div>
            <div class="sv-chat hidden" id="sv-chat">
                <div class="sv-chat-head">CHAT <span id="sv-chat-where"></span></div>
                <div class="sv-chat-list" id="sv-chat-list"></div>
            </div>
            <canvas class="sv-viz" id="sv-viz"></canvas>`;
        document.body.appendChild(el);
        this.canvas = el.querySelector('#sv-viz');
    }

    // Join the Twitch chat read-only once the desk is up, unless someone already joined on the desk.
    _startChat() {
        let saved = '';
        try { saved = localStorage.getItem(CHAT_KEY) || ''; } catch (e) { /* private window: use the default */ }
        this.chatChannel = chatChannel(typeof location !== 'undefined' ? location : null, saved);
        this.chat = [];
        if (!this.chatChannel) return;
        const where = document.getElementById('sv-chat-where');
        if (where) where.textContent = `twitch.tv/${this.chatChannel}`;
        document.getElementById('sv-chat')?.classList.remove('hidden');
        document.getElementById('stream-view')?.classList.add('has-chat');
        setTimeout(() => {
            const tc = this.dj.twitchChat;
            try { if (tc && !tc.isConnected) tc.connectAnonymous(this.chatChannel); } catch (e) { console.warn('stream chat:', e); }
        }, 2000);
        setInterval(() => this._paintChat(), 5000);
    }

    // Called by the desk for each chat line that passed the filter (player._onStreamChatMessage).
    addChat(msg) {
        if (!this.chat) return;
        this.chat = chatLines(this.chat, msg);
        this._paintChat();
    }

    _paintChat() {
        const list = document.getElementById('sv-chat-list');
        if (!list || !this.chat) return;
        this.chat = chatLines(this.chat, null);
        list.replaceChildren(...this.chat.map((l) => {
            const row = document.createElement('div');
            row.className = 'sv-chat-line';
            const who = document.createElement('b');
            who.textContent = l.user;
            if (/^#[0-9a-f]{3,8}$/i.test(l.color)) who.style.color = l.color;
            row.append(who, document.createTextNode(' ' + l.text));
            return row;
        }));
    }

    _card() {
        let state;
        try { state = snapshot(this.dj); } catch (e) { return; }
        state.live_deck = state.live_deck || onAirDeck(this.dj);
        const picked = pickState(state, this._mirror);
        const art = picked.mirrored ? picked.art : state.live_deck ? this.dj.decks?.[state.live_deck]?.metadata?.metadata?.artwork || null : null;
        state = picked.state;
        const c = streamCard(state, art);
        this._lastCard = c;
        const set = (id, v) => { const e = document.getElementById(id); if (e && e.textContent !== v) e.textContent = v; };
        set('sv-title', c.title); set('sv-artist', c.artist); set('sv-time', c.time);
        set('sv-next', c.next ? `Up next: ${c.next}` : '');
        document.getElementById('sv-fill').style.width = `${(c.progress * 100).toFixed(1)}%`;
        document.getElementById('sv-live').classList.toggle('on', !!c.live);
        document.getElementById('stream-view').classList.toggle('deck-b', c.deck === 'B');
        const artUrl = c.art ? `url("${String(c.art).replace(/"/g, '%22')}")` : '';
        for (const id of ['sv-art', 'sv-bg']) { const e = document.getElementById(id); if (e.dataset.art !== artUrl) { e.dataset.art = artUrl; e.style.backgroundImage = artUrl; } }
        this._queue(state.req);
    }

    // The request line's waiting songs, painted only when they change.
    _queue(board) {
        const box = document.getElementById('sv-queue'), list = document.getElementById('sv-queue-list');
        if (!box || !list) return;
        const html = upNextHtml(upNext(board));
        if (list.dataset.html === html) return;
        list.dataset.html = html;
        list.innerHTML = html;
        box.classList.toggle('hidden', !html);
    }

    // Bars from the master output, so the stream moves with the music.
    _tick() {
        requestAnimationFrame(this._tick);
        const an = this.dj.audioRouter?.masterAnalyser, cv = this.canvas;
        if (!an || !cv) return;
        const w = cv.clientWidth, h = cv.clientHeight;
        if (cv.width !== w) cv.width = w;
        if (cv.height !== h) cv.height = h;
        const data = this._data || (this._data = new Uint8Array(an.frequencyBinCount));
        an.getByteFrequencyData(data);
        const g = cv.getContext('2d'), n = 64, bw = w / n;
        g.clearRect(0, 0, w, h);
        const b = document.getElementById('stream-view').classList.contains('deck-b');
        // The waveform (Zaal, 6 Nov: "we should have waveforms"): the live wave over the bars.
        const wave = this._wave || (this._wave = new Uint8Array(an.fftSize));
        an.getByteTimeDomainData(wave);
        g.beginPath();
        for (let i = 0; i < w; i += 2) {
            const y = h * 0.55 + ((wave[Math.floor((i / w) * wave.length)] - 128) / 128) * h * 0.4;
            if (i) g.lineTo(i, y); else g.moveTo(i, y);
        }
        g.strokeStyle = b ? 'rgba(255, 200, 150, 0.85)' : 'rgba(150, 230, 255, 0.85)';
        g.lineWidth = 2;
        g.stroke();
        for (let i = 0; i < n; i++) {
            const v = data[Math.floor((i / n) ** 1.6 * data.length * 0.7)] / 255;
            const bh = Math.max(2, v * h);
            g.fillStyle = b ? `rgba(255, ${107 + v * 80}, 53, ${0.35 + v * 0.6})` : `rgba(0, ${180 + v * 60}, 255, ${0.35 + v * 0.6})`;
            g.fillRect(i * bw + 2, h - bh, bw - 4, bh);
        }
    }
}

// Fewer buttons on the desk (Zaal, 25 Oct: "can we make less buttons"): in SIMPLE view, the extras
// (TRAVEL, FEEDBACK, the shortcuts ?) move into one MORE menu at the end of the top bar.
// Zaal, 6 Nov ("too many buttons ... can u organize it all more"): LOBBIES moves in here too.
export const MORE_IDS = ['travel-mode-btn', 'feedback-btn', 'shortcuts-btn', 'lobbies-btn'];
export function moreMenu(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc || doc.getElementById('more-menu')) return null;
    const settings = doc.getElementById('settings-btn');
    const items = MORE_IDS.map((id) => doc.getElementById(id)).filter(Boolean);
    if (!settings || !items.length) return null;
    const wrap = doc.createElement('div');
    wrap.id = 'more-menu';
    wrap.className = 'toolbar-group more-menu';
    wrap.innerHTML = '<button class="btn-toolbar btn-sm" id="more-btn" aria-haspopup="true" aria-expanded="false" title="Travel mode, feedback, shortcuts">MORE</button><div class="more-panel hidden" id="more-panel" role="menu"></div>';
    settings.insertAdjacentElement('beforebegin', wrap);
    const panel = wrap.querySelector('#more-panel'), btn = wrap.querySelector('#more-btn');
    for (const el of items) { (el.closest('.toolbar-group') && el.closest('.toolbar-group').children.length === 1 ? el.closest('.toolbar-group') : el).classList.add('in-more'); panel.appendChild(el); }
    const open = (on) => { panel.classList.toggle('hidden', !on); btn.setAttribute('aria-expanded', String(on)); };
    btn.addEventListener('click', (e) => { e.stopPropagation(); open(panel.classList.contains('hidden')); });
    doc.addEventListener('click', (e) => { if (!wrap.contains(e.target)) open(false); });
    panel.addEventListener('click', () => setTimeout(() => open(false), 0));
    return wrap;
}
