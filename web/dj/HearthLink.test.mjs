// The deck links to the artist's Hearth, and only to Hearths that exist.   node web/dj/HearthLink.test.mjs
import { HEARTHS, hearthFor } from './HearthLink.js';
let failed = 0, passed = 0;
const check = (label, cond) => { cond ? passed++ : failed++; console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}`); };
check('artist field matches', hearthFor('IMan Afrikah', 'OHNAHJI')?.url.endsWith('/c/iman-afrikah'));
check('case and spaces do not matter', !!hearthFor('  iman  AFRIKAH ', 'x'));
check('our upload: "COC V2 by IMan Afrikah" under The ZAO', !!hearthFor('The ZAO', 'COC V2 by IMan Afrikah'));
check('another artist gets no link', hearthFor('N3M3SIS', 'Estilo') === null);
check('a name that only contains it gets no link', hearthFor('Not IMan Afrikah', 'x') === null);
check('empty deck gets no link', hearthFor('', 'No Track Loaded') === null);
check('every Hearth is on trysparkz.com and dated', HEARTHS.every((h) => /^https:\/\/trysparkz\.com\/c\/[a-z0-9-]+$/.test(h.url) && /^\d{4}-\d\d-\d\d$/.test(h.seenOn)));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
