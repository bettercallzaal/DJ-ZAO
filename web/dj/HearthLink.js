// HearthLink.js — the song on a deck links to its artist's Hearth on Sparkz (doc 2783, idea 3).
// Only Hearths opened and seen live are listed: Sparkz answers 200 with an empty page for a name
// it does not know, so a guessed link would look fine and lead nowhere. To add one, open
// trysparkz.com/c/<slug>, check the page shows the artist's name, then add the line.
// hearthFor is pure: see HearthLink.test.mjs.
export const HEARTHS = [
    { artist: 'IMan Afrikah', url: 'https://trysparkz.com/c/iman-afrikah', seenOn: '2026-12-12' },
];

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

// The artist field names them, or the title ends "by <artist>" (our own uploads under The ZAO).
export function hearthFor(artist, title) {
    const a = norm(artist), t = norm(title);
    return HEARTHS.find((h) => { const n = norm(h.artist); return a === n || t.endsWith(` by ${n}`); }) || null;
}

export class HearthLink {
    constructor() {
        if (typeof document === 'undefined') return;
        const st = document.createElement('style');
        st.textContent = `
            .hearth-link{display:inline-flex;align-items:center;min-height:24px;font-size:12px;font-weight:600;color:#f5a623;text-decoration:none;white-space:nowrap}
            .hearth-link:hover,.hearth-link:focus-visible{text-decoration:underline}
            .hearth-link[hidden]{display:none}
            @media (max-width:640px){.hearth-link{min-height:44px}}`;
        document.head.appendChild(st);
        for (const k of ['a', 'b']) this._watch(k);
    }

    _watch(k) {
        const title = document.getElementById(`deck-${k}-title`), artist = document.getElementById(`deck-${k}-artist`);
        if (!title || !artist) return;
        const link = document.createElement('a');
        link.className = 'hearth-link'; link.id = `deck-${k}-hearth`; link.target = '_blank'; link.rel = 'noopener'; link.hidden = true;
        link.textContent = 'Back on Sparkz';
        artist.after(link);
        const paint = () => {
            const h = hearthFor(artist.textContent, title.textContent);
            link.hidden = !h;
            if (!h) return link.removeAttribute('href');
            link.href = h.url; link.setAttribute('aria-label', `Back ${h.artist} on Sparkz`);
        };
        const mo = new MutationObserver(paint);
        for (const el of [title, artist]) mo.observe(el, { childList: true, characterData: true, subtree: true });
        paint();
    }
}
