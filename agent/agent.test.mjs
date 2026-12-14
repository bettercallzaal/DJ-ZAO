// The DJ ZAO agent against the real desk side (AgentHost), over an in-memory broker.
//   node agent/agent.test.mjs

let failed = 0, passed = 0;
const check = (label, cond) => { cond ? passed++ : failed++; console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}`); };
globalThis.document = { getElementById: () => null };

const { linkKeys, seal, unseal, fresh } = await import('../web/dj/RemoteLink.js');
const { AgentHost } = await import('../web/dj/AgentLink.js');
const { PICK_KIND } = await import('../web/dj/AgentPick.js');
const { DjZaoAgent, askModel, isFreeModel, DEFAULT_MODEL, DEFAULT_MODEL_2 } = await import('./dj-zao-agent.mjs');

// No fixed sleeps: each step waits for the thing it checks, polling, and gives up after 5 s
// (a slow machine only makes it wait longer, never fail). A check that something did NOT
// happen reads a counter the awaited call already set, so it needs no wait at all.
const until = async (cond, ms = 5000) => { const end = Date.now() + ms; while (!cond()) { if (Date.now() > end) return false; await new Promise((r) => setTimeout(r, 5)); } return true; };
const store = () => ({ data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; }, removeItem(k) { delete this.data[k]; } });

// One in-memory broker: every client subscribed to a topic gets what is published on it.
const bus = { subs: [] };
const publish = (topic, payload) => { for (const s of bus.subs) if (s.topic === topic) s.fn(topic, Buffer.from(payload)); };
function fakeConnect() {
    const handlers = {};
    const c = {
        connected: true,
        on(ev, fn) { handlers[ev] = fn; if (ev === 'connect') setTimeout(fn, 0); return c; },
        subscribe(topic) { bus.subs.push({ topic, fn: (t, p) => handlers.message?.(t, p) }); },
        publish(topic, payload) { publish(topic, payload); },
        end() { c.connected = false; },
    };
    return c;
}
// The desk's side of the relay, the same sealing as RemoteLink.Relay, on the same bus.
class FakeRelay {
    constructor({ token, role, onMessage }) { Object.assign(this, { token, role, onMessage, seen: new Map() }); }
    async open() {
        this.keys = await linkKeys(this.token);
        bus.subs.push({ topic: `${this.keys.channel}/up`, fn: async (_t, p) => { const m = await unseal(this.keys.key, p.toString()); if (m && fresh(m, this.seen)) this.onMessage(m); } });
    }
    async send(obj) { publish(`${this.keys.channel}/down`, await seal(this.keys.key, { ...obj, ts: Date.now(), id: Math.random().toString(16).slice(2) })); }
    close() {}
}

const set = [
    { id: 's1', title: 'Clash', artist: 'A', bpm: 128, key: '3B' },
    { id: 's2', title: 'Fits', artist: 'B', bpm: 121, key: '8A' },
];
let clock = 1_000_000;
const host = new AgentHost({ RelayClass: FakeRelay, storage: store(), session: store(), secrets: () => [], now: () => clock, director: { pickable: () => set, swap: () => true, refresh: () => {} } });
const made = host.add('DJ ZAO agent');
host.grant(made.agent.id, PICK_KIND, true);
await host.start();

console.log('Joining');
check('a key that is not an agent key is refused', (() => { try { new DjZaoAgent({ key: 'abc' }); return false; } catch (e) { return /mza1/.test(e.message); } })());
const agent = new DjZaoAgent({ key: made.key, connect: fakeConnect, brokers: ['mem://'], apiKey: '' });
await agent.start();
await until(() => host.connected(made.agent.id));
check('the desk sees it connected after hello', host.connected(made.agent.id));

console.log('Picking');
check('nothing is picked before the song on air is known', host.picks.picks.length === 0 && agent.stats.picks === 0);
clock += 6000;   // past the desk's one set list per 5 seconds
host.sendEvent({ v: 1, type: 'track.changed', at: Date.now(), seq: 1, data: { title: 'On air', artist: 'N', bpm: 120, key: 'Am' } });
await until(() => agent.onAir?.key === 'Am' && agent.stats.waiting === 1 && host.shownPicks().length === 1);
check('the song on air reaches the agent', agent.onAir?.key === 'Am');
const shown = host.shownPicks();
check('one pick reaches the DJ ZAO bar', shown.length === 1);
check('it is the song that mixes, with the rules\' reason', shown[0]?.id === 's2' && shown[0]?.why === 'same key, +1 BPM');
check('it is labelled with the desk\'s name for the agent', shown[0]?.agent === 'DJ ZAO agent');
check('the agent heard it is waiting for the DJ', agent.stats.waiting === 1 && agent.stats.picks === 1);
await agent.onTracks(set);   // stats.picks moves before any send, so this is settled
check('the same situation does not send the same pick again', agent.stats.picks === 1);
clock += 31000;
check('nothing played by itself: the pick waits for a tap', host.picks.picks.length === 1);

console.log('Muted');
host.setMuted(true);
check('MUTE ALL AGENTS drops the pick', host.shownPicks().length === 0);
agent.lastPicked = null; agent.lastList = '';
await agent.onTracks(set);
await until(() => agent.stats.refused >= 1);
check('a pick while muted is refused by the desk', agent.stats.refused >= 1 && host.picks.picks.length === 0);
host.setMuted(false);

console.log('The model');
const top = set;
const ok = await askModel({ apiKey: 'k', models: ['x/m1:free'], top, onAir: null, fetchImpl: async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '{"id":"s1","why":"lifts the room"}' } }] }) }) });
check('a usable answer is taken, with the model named', ok?.id === 's1' && ok.why === 'lifts the room' && ok.model === 'x/m1:free');
let calls = 0;
const second = await askModel({ apiKey: 'k', models: ['x/m1:free', 'x/m2:free'], top, onAir: null, fetchImpl: async () => { calls++; return calls === 1 ? { ok: false, status: 429 } : { ok: true, json: async () => ({ choices: [{ message: { content: '{"id":"s2","why":"keeps the key"}' } }] }) }; } });
check('a rate-limited model falls through to the second', second?.model === 'x/m2:free' && calls === 2);
check('no key means no call at all', await askModel({ apiKey: '', models: ['x/m1:free'], top, onAir: null, fetchImpl: async () => { throw new Error('called'); } }) === null);
check('a thrown fetch gives null, so the rules stand', await askModel({ apiKey: 'k', models: ['x/m1:free'], top, onAir: null, fetchImpl: async () => { throw new Error('down'); } }) === null);

console.log('Free models only');
check('both default models are free', isFreeModel(DEFAULT_MODEL) && isFreeModel(DEFAULT_MODEL_2));
check('a paid or malformed model id is not free', ['example-paid/model-a', 'madeup/pro-model', 'example/auto', 'x/m1:free ', 'x/m1:freeish', 'x/m1:free:extended', ':free', 'm1:free', '', null].every((m) => !isFreeModel(m)));
let paidCalls = 0;
const paid = await askModel({ apiKey: 'k', models: ['example-paid/model-a'], top, onAir: null, fetchImpl: async () => { paidCalls++; return { ok: true, json: async () => ({ choices: [{ message: { content: '{"id":"s1","why":"x"}' } }] }) }; } });
check('a paid model is never called, so the rules stand', paid === null && paidCalls === 0);
let mixCalls = [];
const mixed = await askModel({ apiKey: 'k', models: ['example-paid/model-a', 'x/m2:free'], top, onAir: null, fetchImpl: async (_u, init) => { mixCalls.push(JSON.parse(init.body).model); return { ok: true, json: async () => ({ choices: [{ message: { content: '{"id":"s2","why":"keeps the key"}' } }] }) }; } });
check('a paid first model is skipped and the free second is used', mixed?.model === 'x/m2:free' && mixCalls.join() === 'x/m2:free');
let refusedAtStart = '';
try { new DjZaoAgent({ key: made.key, models: ['example-paid/model-a', DEFAULT_MODEL_2] }); } catch (e) { refusedAtStart = e.message; }
check('a paid model in the env is refused at start', /only free OpenRouter models/.test(refusedAtStart) && /example-paid\/model-a/.test(refusedAtStart));

agent.stop();
host.stop();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
