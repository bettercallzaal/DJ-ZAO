// How the DJ ZAO agent picks the next song.
//   node agent/pick.test.mjs

let failed = 0, passed = 0;
const check = (label, cond) => { cond ? passed++ : failed++; console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}`); };

const { camelot, keyDistance, bpmGap, rank, rulesPick, rulesWhy, modelPrompt, readModelAnswer, unsafeWhy, WHY_MAX, TOP_N } = await import('./pick.mjs');

console.log('Keys');
check('Camelot codes pass through', camelot('8a') === '8A' && camelot('12B') === '12B');
check('short and long names map', camelot('Am') === '8A' && camelot('A minor') === '8A' && camelot('C') === '8B' && camelot('F#m') === '11A' && camelot('Bb major') === '6B');
check('junk is null', camelot('') === null && camelot('H') === null && camelot('13A') === null && camelot(null) === null);
check('same key is 0', keyDistance('Am', '8A') === 0);
check('one step round the wheel is 1, across 12 to 1 too', keyDistance('8A', '9A') === 1 && keyDistance('12B', '1B') === 1);
check('relative major or minor is 1', keyDistance('Am', 'C') === 1);
check('a clash or an unknown key is 2', keyDistance('8A', '3B') === 2 && keyDistance('8A', null) === 2);

console.log('Tempo');
check('plain gap', bpmGap(120, 124) === 4);
check('half and double time count as the same tempo', bpmGap(70, 140) === 0 && bpmGap(140, 71) === 2);
check('unknown tempo is far', bpmGap(null, 120) === 99 && bpmGap(0, 120) === 99);

console.log('Ranking');
const set = [
    { id: 'a', title: 'Clash', artist: 'X', bpm: 121, key: '3B' },
    { id: 'b', title: 'Neighbour far', artist: 'Y', bpm: 132, key: '9A' },
    { id: 'c', title: 'Same key close', artist: 'Z', bpm: 124, key: 'Am' },
    { id: 'd', title: 'Same key closer', artist: 'W', bpm: 121, key: '8A' },
];
const onAir = { title: 'Now', artist: 'N', bpm: 120, key: 'A minor' };
const order = rank(set, onAir).map((r) => r.t.id);
check('key first, then tempo', order.join('') === 'dcba');
check('nothing on air keeps the set order', rank(set, null).map((r) => r.t.id).join('') === 'abcd');
check('songs without an id are dropped', rank([{ title: 'no id' }, ...set], onAir).length === 4);
const p = rulesPick(set, onAir);
check('the rules pick the best and say why', p.id === 'd' && p.why === 'same key, +1 BPM');
check('an empty set gives no pick', rulesPick([], onAir) === null);
check('a reason with nothing on air', rulesWhy(rank(set, null)[0], null) === 'next in the set');
check('the same tempo reads as such', rulesWhy({ t: { bpm: 120 }, k: 1, g: 0 }, onAir) === 'key mixes, same tempo');

console.log('The model');
const top = rank(set, onAir).slice(0, TOP_N).map((r) => r.t);
const prompt = modelPrompt(top, onAir);
check('the prompt lists only the top candidates', prompt.includes('d | Same key closer') && !prompt.includes('Clash') && top.length === 3);
check('the prompt holds no link', !/https?:/.test(prompt));
check('a good answer is read', JSON.stringify(readModelAnswer('Sure! {"id": "c", "why": "same key, lifts the energy"}', top)) === JSON.stringify({ id: 'c', why: 'same key, lifts the energy' }));
check('an id outside the candidates is refused', readModelAnswer('{"id": "a", "why": "x"}', top) === null);
check('a reason with a link is refused', readModelAnswer('{"id": "c", "why": "see https://x.y"}', top) === null && readModelAnswer('{"id": "c", "why": "buy at shop.com"}', top) === null);
check('a reason with a bare .org, .io or other domain is refused', ['find it at shop.org', 'stream on artist.io/track', 'see Label.Records.net', 'mailto:a', 'ftp://x', 'javascript:alert(1)'].every((w) => readModelAnswer(JSON.stringify({ id: 'c', why: w }), top) === null));
check('a reason with markup is refused', ['<b>loud</b>', '<img src=x onerror=1>', '[click](here)', '**same key**', '`code`', '# big', 'a | b', 'lifts &amp; drives', '_soft_'].every((w) => readModelAnswer(JSON.stringify({ id: 'c', why: w }), top) === null));
check('plain reasons still pass, numbers and dots included', ['same key, +1 BPM', 'keeps the 128 BPM pace. Builds energy.', "it's a 2.5 minute bridge", 'next in the set'].every((w) => readModelAnswer(JSON.stringify({ id: 'c', why: w }), top)?.why === w));
check('fullwidth markup and links are caught after NFKC', ['\uFF1Cb\uFF1Eloud', '\uFF3Bclick\uFF3D', '\uFF4E\uFF4E\uFF4E\uFF0E\uFF58\uFF59\uFF5A', 'shop\uFF0Eorg'].every((w) => unsafeWhy(w) && readModelAnswer(JSON.stringify({ id: 'c', why: w }), top) === null));
check('the rules reasons are all plain', !unsafeWhy('same key, +1 BPM') && !unsafeWhy('next in the set'));
check('no reason, broken JSON or no JSON is refused', readModelAnswer('{"id": "c"}', top) === null && readModelAnswer('{"id": "c", "why": ', top) === null && readModelAnswer('I pick c', top) === null);
check('a long reason is cut to the desk limit', readModelAnswer(`{"id": "c", "why": "${'x'.repeat(300)}"}`, top).why.length === WHY_MAX);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
