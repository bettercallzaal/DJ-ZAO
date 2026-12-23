// Listener home launch copy. Run with node web/dj/LaunchCopy.test.mjs.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { ARTIST_OK } from './ArtistOk.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
let passed = 0, failed = 0;
const check = (name, cond) => { if (cond) { passed++; console.log('  ok  ', name); } else { failed++; console.log('  FAIL', name); } };
console.log('LaunchCopy');

const link = html.match(/<a\b([^>]*\bclass="lh-play"[^>]*)>/);
const sub = html.match(/<p class="lh-sub">([^<]*)<\/p>/)?.[1];
check('launch link is hidden by default', /\shidden(?:\s|$)/.test(link?.[1] ?? ''));
check('launch link CSS preserves the hidden state', /#listen-home \.lh-play\[hidden\]\s*\{\s*display:\s*none;/.test(html));
check('default copy explains that the mix is waiting on artist OKs', /artist gives their OK/.test(sub ?? ''));
check('listener home has no fixed launch count', !/13 songs|40 minutes/i.test(sub ?? ''));
check('play control is a large touch target', /#listen-home \.lh-play\s*\{[^}]*min-height:\s*64px/.test(html));
check('secondary controls are at least 48px', /#listen-home \.lh-links a,\s*#listen-home \.lh-dj\s*\{[^}]*min-height:\s*48px/.test(html));
const short = html.match(/@media \(max-height: 520px\)\s*\{([\s\S]*?\})\s*\}/)?.[1] ?? '';
check('secondary controls stay at least 48px on short screens', /#listen-home \.lh-links a,\s*#listen-home \.lh-dj\s*\{[^}]*min-height:\s*48px/.test(short));
check('listener home keeps the notch clear', /env\(safe-area-inset-top\)/.test(html) && /env\(safe-area-inset-bottom\)/.test(html));
check('listener home does not scroll sideways', /#listen-home\s*\{[^}]*overflow-x:\s*hidden/.test(html));

const script = html.match(/<script type="module">\s*import \{ ARTIST_OK \} from '\.\/dj\/ArtistOk\.js';([\s\S]*?)<\/script>/)?.[1];
check('listener home imports ARTIST_OK', Boolean(script));
if (script) {
    function renderLaunch(list) {
        const play = { hidden: true };
        const subtitle = { textContent: sub };
        const document = { querySelector: (selector) => ({
            '#listen-home .lh-play': play,
            '#listen-home .lh-sub': subtitle,
        })[selector] };
        runInNewContext(script, { ARTIST_OK: list, document });
        return { hidden: play.hidden, copy: subtitle.textContent };
    }
    const empty = renderLaunch([]);
    check('empty OK list keeps the link hidden and the waiting copy', empty.hidden && empty.copy === sub);
    const one = renderLaunch([{ id: 'W0V7J0', okBy: 'IMan', okOn: '2026-12-06' }]);
    check('one OK shows the link and the mix name without a count', !one.hidden && one.copy === 'WaveWarZ Africa launch mix.');
    if (ARTIST_OK.length === 0) check('shipped empty list keeps the link hidden', renderLaunch(ARTIST_OK).hidden);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
