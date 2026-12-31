#!/usr/bin/env node
// dj-zao-agent.mjs: DJ ZAO's own agent. It suggests the next song in a running DJ ZAO set, and
// nothing else. Research doc 2779; Zaal's yes, 12 Dec 2026 (iman-desk #266).
//
// It runs on the DJ's own machine and joins the desk the way every agent does (AgentLink.js):
// with its own key, on its own sealed channel, never the phone link. It asks for the songs
// left in the set, ranks them against the song on air (pick.mjs), and sends one pick with a
// reason. The pick shows in the DJ ZAO bar as "AI PICK FROM DJ ZAO AGENT" and plays only if
// the DJ taps it. It never plays, cues, loads, posts or sends audio; the desk would refuse it.
//
//   DJZAO_AGENT_KEY      the mza1. key the desk shows once (Settings > Agents > ADD). Required.
//   OPENROUTER_API_KEY   optional. Without it, the agent picks by key and tempo only.
//   DJZAO_AGENT_TASTE    optional, where to keep what this DJ tends to take (taste.json here).
//                        It stays on this machine. Delete the file to start fresh.
//   DJZAO_AGENT_MODEL    optional, a free OpenRouter model (default below), and
//   DJZAO_AGENT_MODEL_2  a second one, tried when the first does not answer.
//                        Only free models (ids ending in :free) are allowed: Zaal's yes was for
//                        a free model. Any other id is refused at start and never called.
//
// Run:  cd agent && npm install && DJZAO_AGENT_KEY=mza1.... node dj-zao-agent.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BROKERS, linkKeys, seal, unseal, fresh } from '../web/dj/RemoteLink.js';
import { tokenFromKey } from '../web/dj/AgentLink.js';
import { PICK_RATE_MS } from '../web/dj/AgentPick.js';
import { rank, rulesPick, modelPrompt, readModelAnswer, TOP_N } from './pick.mjs';
import { learn, readTaste, sameSong, writeTaste } from './taste.mjs';

export const DEFAULT_MODEL = 'google/gemma-4-31b-it:free';
export const DEFAULT_MODEL_2 = 'nvidia/nemotron-3.5-lightning:free';
const ASK_EVERY_MS = PICK_RATE_MS + 5000;   // the desk allows one pick every 30 s
const MODEL_TIMEOUT_MS = 12000;

// A free OpenRouter model id: provider/name ending in :free. Anything else could be billed.
export const isFreeModel = (id) => typeof id === 'string' && /^[a-z0-9][\w.-]*\/[\w.-]+(?::[\w.-]+)*:free$/i.test(id) && !/\s/.test(id);

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');

// A free model, asked to choose among the rules' top 3. Null on any failure: the rules stand.
export async function askModel({ apiKey, models, top, onAir, fetchImpl = fetch }) {
    if (!apiKey || !top.length) return null;
    for (const model of models.filter(Boolean)) {
        if (!isFreeModel(model)) { log(`model ${model}: not a free model (:free), not called`); continue; }
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), MODEL_TIMEOUT_MS);
        try {
            const r = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
                method: 'POST',
                signal: ctrl.signal,
                headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'X-Title': 'DJ ZAO agent' },
                body: JSON.stringify({ model, max_tokens: 120, temperature: 0.4, messages: [{ role: 'user', content: modelPrompt(top, onAir) }] }),
            });
            if (!r.ok) { log(`model ${model}: HTTP ${r.status}`); continue; }
            const j = await r.json();
            const pick = readModelAnswer(j?.choices?.[0]?.message?.content, top);
            if (pick) return { ...pick, model };
            log(`model ${model}: answer not usable, rules pick stands`);
        } catch (e) {
            log(`model ${model}: ${e.name === 'AbortError' ? 'timed out' : 'no answer'}`);
        } finally {
            clearTimeout(timer);
        }
    }
    return null;
}

export class DjZaoAgent {
    constructor({ key, apiKey = '', models = [DEFAULT_MODEL, DEFAULT_MODEL_2], connect = null, brokers = BROKERS, fetchImpl = fetch, taste = new Map(), saveTaste = null } = {}) {
        const token = tokenFromKey(key);
        if (!token) throw new Error('DJZAO_AGENT_KEY is not an agent key (it starts with mza1.)');
        const paid = models.filter((m) => m && !isFreeModel(m));
        if (paid.length) throw new Error(`only free OpenRouter models are allowed (ids ending in :free), refused: ${paid.join(', ')}`);
        Object.assign(this, { token, apiKey, models, connect, brokers, fetchImpl, taste, saveTaste });
        this.offered = null;     // the pick the desk is showing, until a song comes on air
        this.clients = [];
        this.seen = new Map();
        this.onAir = null;       // the last track.changed the desk sent
        this.lastPicked = null;  // the song id last suggested, so the same pick is not resent
        this.lastList = '';
        this.stats = { picks: 0, waiting: 0, refused: 0, model: 0 };
    }

    async start() {
        this.keys = await linkKeys(this.token);
        // mqtt is loaded only here, so the tests run without installing it
        if (!this.connect) this.connect = (await import('mqtt')).default.connect;
        for (const url of this.brokers) {
            const c = this.connect(url, { clean: true, keepalive: 10, reconnectPeriod: 2000, connectTimeout: 8000, clientId: `mza${hex(8)}` });
            c.on('connect', () => { c.subscribe(`${this.keys.channel}/down`, { qos: 0 }); this.send({ t: 'hello' }); });
            c.on('error', () => { /* the other broker carries on */ });
            c.on('message', async (_topic, payload) => {
                const msg = await unseal(this.keys.key, payload.toString());
                if (msg && fresh(msg, this.seen)) this.onMessage(msg);
            });
            this.clients.push(c);
        }
        // Ask for the set on a steady beat; the desk answers only while a set runs and only if
        // the DJ granted this agent song picks.
        this.timer = setInterval(() => { this.send({ t: 'ping', n: Date.now() % 1e6 }); this.send({ t: 'tracks' }); }, ASK_EVERY_MS);
        log('DJ ZAO agent started: waiting for the desk');
    }

    stop() {
        clearInterval(this.timer);
        for (const c of this.clients) { try { c.end(true); } catch (e) { /* gone */ } }
        this.clients = [];
    }

    async send(obj) {
        if (!this.keys) return;
        const payload = await seal(this.keys.key, { ...obj, ts: Date.now(), id: hex(8) });
        for (const c of this.clients) if (c.connected) c.publish(`${this.keys.channel}/up`, payload, { qos: 0 });
    }

    async onMessage(msg) {
        // Both brokers carry a hello, so the desk may welcome twice: answer the first only
        if (msg.t === 'welcome') { if (!this.welcomed) { this.welcomed = true; log(`desk says welcome, as "${msg.name}"`); this.send({ t: 'tracks' }); } return; }
        if (msg.t === 'muted') { log(msg.on ? 'the DJ muted all agents: quiet until unmuted' : 'agents unmuted'); return; }
        // A new song on air is a new situation: ask for the set again at once
        if (msg.t === 'ev' && msg.ev?.type === 'track.changed') { this.learnFrom(msg.ev.data); this.onAir = msg.ev.data || null; this.lastPicked = null; this.send({ t: 'tracks' }); return; }
        if (msg.t === 'pick') {
            if (msg.status === 'waiting') { this.stats.waiting++; if (this.offered) this.offered.shown = true; }
            else { this.offered = null; this.stats.refused++; this.lastPicked = null; this.lastList = ''; }   // try again on the next ask
            log(`pick ${msg.status}${msg.reason ? `: ${msg.reason}` : ''}`);
            return;
        }
        if (msg.t === 'tracks') {
            if (msg.reason) { log(`no set list: ${msg.reason}`); return; }
            await this.onTracks(Array.isArray(msg.list) ? msg.list : []);
        }
    }

    // The song that just came on air settles the pick the desk was showing: taken or passed.
    learnFrom(song) {
        const o = this.offered;
        if (!o?.shown || !song || sameSong(song, this.onAir)) return;
        this.offered = null;
        const taken = sameSong(song, o.song);
        this.taste = learn(this.taste, o.song.artist, taken);
        log(`${taken ? 'taken' : 'passed'}: ${o.song.title}`);
        try { this.saveTaste?.(writeTaste(this.taste)); } catch (e) { log(`taste not saved: ${e.message}`); }
    }

    // One pick per new situation: a new song on air or a changed list. Same pick, no resend.
    // Nothing is picked until the desk has said what is on air (track.changed, sent while ON
    // AIR): without it a pick could only repeat the set's own order.
    async onTracks(list) {
        const sig = list.map((t) => t.id).join('|');
        if (!list.length) { this.lastList = sig; return; }
        if (!this.onAir) { if (sig !== this.lastList) log('waiting for the song on air before picking'); this.lastList = sig; return; }
        const rules = rulesPick(list, this.onAir, this.taste);
        if (!rules || (rules.id === this.lastPicked && sig === this.lastList)) return;
        this.lastList = sig;
        const top = rank(list, this.onAir, this.taste).slice(0, TOP_N).map((r) => r.t);
        const model = await askModel({ apiKey: this.apiKey, models: this.models, top, onAir: this.onAir, fetchImpl: this.fetchImpl });
        const pick = model || rules;
        if (model) this.stats.model++;
        if (pick.id === this.lastPicked) return;
        this.lastPicked = pick.id;
        this.stats.picks++;
        const song = list.find((t) => t.id === pick.id);
        log(`suggesting ${song?.title || pick.id}: ${pick.why}${model ? ` (${model.model})` : ' (rules)'}`);
        this.offered = song ? { song, shown: false } : null;
        await this.send({ t: 'recommend', track: pick.id, why: pick.why });
    }
}

// Run as a program (not when imported by a test)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const env = process.env;
    const tasteFile = env.DJZAO_AGENT_TASTE || fileURLToPath(new URL('./taste.json', import.meta.url));
    let taste = new Map();
    try { taste = readTaste(JSON.parse(readFileSync(tasteFile, 'utf8'))); } catch (e) { if (e.code !== 'ENOENT') log(`taste file not readable, starting fresh: ${e.message}`); }
    let agent;
    try {
        agent = new DjZaoAgent({ key: env.DJZAO_AGENT_KEY, apiKey: env.OPENROUTER_API_KEY || '', models: [env.DJZAO_AGENT_MODEL || DEFAULT_MODEL, env.DJZAO_AGENT_MODEL_2 || DEFAULT_MODEL_2], taste, saveTaste: (t) => writeFileSync(tasteFile, JSON.stringify(t, null, 1)) });
    } catch (e) {
        console.error(e.message);
        process.exit(1);
    }
    if (!env.OPENROUTER_API_KEY) log('no OPENROUTER_API_KEY: picking by key and tempo only');
    await agent.start();
    const bye = () => { log(`stopping. picks sent ${agent.stats.picks}, waiting ${agent.stats.waiting}, refused ${agent.stats.refused}, by the model ${agent.stats.model}`); agent.stop(); process.exit(0); };
    process.on('SIGINT', bye);
    process.on('SIGTERM', bye);
}
