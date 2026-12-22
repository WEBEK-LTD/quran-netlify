#!/usr/bin/env python3
"""Builds the full-page Madani mushaf (604 pages × 15 lines, Hafs) for the reader's «صفحة كاملة» view.

Output: public/mushaf/madani/
    p001.json … p604.json   one page: {p, l: [line…]}
        line = {t:'s', s:<surah>}                       surah title
             | {t:'b'}                                  basmala
             | {t:'a', c:<1 centred>, g:'<glyphs>', x:'<Hafs text>', k:[[s, a, glyphCount]…]}
               g: the line in the page's own font, words separated by spaces;
               x: the same words in Unicode (screen readers, copy);
               k: [[surah, ayah, n]…] the ayah of each run of n space-separated glyph groups (taps, highlight).
    f001.woff2 … f604.woff2 the page fonts, cut down to the glyphs the page uses

Sources (data only):
  - Page fonts QCF2001–QCF2604.ttf: King Fahd Glorious Quran Printing Complex (KFGQPC),
    «مصحف المدينة النبوية للنشر الحاسوبي» v2 (1421H edition), free download from qurancomplex.gov.sa.
  - Line layout and word text: QUL (qul.tarteel.ai) exports qpc-v2-15-lines.db and qpc-hafs-word-by-word.db.
  - Cross-check: github.com/zonetecde/mushaf-layout (per-word QPC V2 glyphs, gathered independently).
The glyph of every word is computed from the layout, compared with the cross-check and looked up in
the page font; any disagreement stops the build.

    python3 scripts/build-mushaf.py LINES_DB WORDS_DB FONTS_DIR CHECK_DIR
"""
import json, os, sqlite3, sys
from fontTools.ttLib import TTFont
from fontTools import subset

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'mushaf', 'madani')

FIRST = 0xFC41
# Pause, sajdah and hizb marks that the font draws as a separate glyph after the word.
TRIGGERS = set('\u06D6\u06D7\u06D8\u06DA\u06DB\u06DC\u06DE\u06E4\u06E9')
# Words where the font differs from that rule: location → glyph offsets used by the word
# (several numbers = several glyphs; None between two = a space between them).
SPECIAL = {
    '2:245:14': [0], '3:78:23': [0], '7:69:22': [0, 1], '40:77:5': [0], '52:37:7': [0],
    '19:38:5': [0, 1], '37:130:3': [0, 1], '40:77:4': [0, 1],
    '7:47:1': [0, None, 1], '53:26:1': [0, None, 1],
}


def word_glyphs(loc, text, base):
    """→ (glyph string, glyphs used)"""
    if loc in SPECIAL:
        offs = SPECIAL[loc]
        s = ''.join(' ' if o is None else chr(base + o) for o in offs)
        return s, sum(1 for o in offs if o is not None)
    n = 1 + sum(1 for ch in text if ch in TRIGGERS)
    return ''.join(chr(base + i) for i in range(n)), n


def main(lines_db, words_db, fonts_dir, check_dir):
    os.makedirs(OUT, exist_ok=True)
    L = sqlite3.connect(lines_db)
    W = sqlite3.connect(words_db)
    words = {r[0]: r[1:] for r in W.execute('SELECT id, location, surah, ayah, text FROM words')}
    rows = {}
    for r in L.execute('SELECT page_number, line_number, line_type, is_centered, first_word_id, last_word_id, surah_number FROM pages ORDER BY page_number, line_number'):
        rows.setdefault(r[0], []).append(r)
    assert sorted(rows) == list(range(1, 605)), 'need 604 pages'
    bad = []
    total_font = 0
    checked_words = [0]
    pages_out = []
    seen_words = 0
    check_words = {}
    for p in range(1, 605):
        check = json.load(open(os.path.join(check_dir, f'page-{p:03d}.json'), encoding='utf-8'))
        for cl in check['lines']:
            for w in cl.get('words', []):
                check_words[w['location']] = w['qpcV2']
    for p in range(1, 605):
        cum = 0
        page_glyphs = {}
        lines = []
        used = set()
        for (_, ln, typ, centred, a, b, surah) in rows[p]:
            if typ == 'surah_name':
                lines.append({'t': 's', 's': int(surah)})
                continue
            if typ == 'basmallah':
                lines.append({'t': 'b'})
                continue
            assert typ == 'ayah', typ
            g, x, keys = [], [], []
            for wid in range(int(a), int(b) + 1):
                loc, s, ay, text = words[wid]
                glyph, n = word_glyphs(loc, text, FIRST + cum)
                cum += n
                page_glyphs[loc] = glyph
                seen_words += 1
                # the cross-check lists each ayah's number together with its last word
                g.append(glyph)
                x.append(text)
                used.update(ch for ch in glyph if ch != ' ')
                tokens = len(glyph.split(' '))   # 7:47:1 and 53:26:1 are two space-separated glyphs
                if keys and keys[-1][0] == s and keys[-1][1] == ay:
                    keys[-1][2] += tokens
                else:
                    keys.append([s, ay, tokens])
            lines.append({'t': 'a', 'c': int(centred or 0), 'g': ' '.join(g), 'x': ' '.join(x), 'k': keys})
        # 1) the page font holds exactly the glyphs U+FC41… of its page: the count must match to the last one
        src = os.path.join(fonts_dir, f'QCF2{p:03d}.ttf')
        font = TTFont(src)
        have = {c for c in font.getBestCmap() if FIRST <= c < 0xFD5A}
        want = {ord(c) for c in used}
        # pages 256 and 270: the font carries some unused glyphs after the page's own (checked by eye)
        if not want <= have or (have != want and p not in (256, 270)):
            bad.append(f'page {p}: font has {len(have)} glyphs, the page uses {len(want)}')
            continue
        # 2) word by word against the independent source (it joins each ayah's number to its last word)
        same = diff = 0
        for loc, glyph in page_glyphs.items():
            if loc in check_words:
                theirs = check_words[loc].split(' ')
                # theirs = the word's glyphs, then the ayah number's glyph when the word ends an ayah
                ok = glyph == check_words[loc] or (len(theirs) > 1 and glyph == ' '.join(theirs[:-1])) \
                    or (loc in ('7:47:1', '53:26:1') and glyph.replace(' ', '') == check_words[loc])
                same += ok
                if not ok:
                    diff += 1
                    bad.append(f'page {p}: {loc} {glyph!r} vs {check_words[loc]!r}')
        checked_words[0] += same
        if diff:
            continue
        pages_out.append((p, lines, font, used))
    if bad:
        print('\n'.join(bad[:40]))
        sys.exit(f'{len(bad)} problems; nothing written')
    if os.environ.get("CHECK_ONLY"): sys.exit(f"checks passed ({checked_words[0]} words)")
    for p, lines, font, used in pages_out:
        json.dump({'p': p, 'l': lines}, open(os.path.join(OUT, f'p{p:03d}.json'), 'w', encoding='utf-8'),
                  ensure_ascii=False, separators=(',', ':'))
        opts = subset.Options()
        opts.flavor = 'woff2'
        opts.layout_features = ['*']
        opts.name_IDs = ['*']
        opts.notdef_outline = True
        opts.glyph_names = False
        opts.hinting = False
        sub = subset.Subsetter(opts)
        sub.populate(unicodes=sorted(ord(c) for c in used) + [0x20])
        sub.subset(font)
        dst = os.path.join(OUT, f'f{p:03d}.woff2')
        subset.save_font(font, dst, opts)
        total_font += os.path.getsize(dst)
    first = []
    for p, lines, _, _ in pages_out:
        k = next(l['k'][0] for l in lines if l['t'] == 'a')
        first.append([k[0], k[1]])
    with open(os.path.join(HERE, '..', 'src', 'mushaf', 'madaniPages.js'), 'w', encoding='utf-8') as f:
        f.write('// First ayah [surah, ayah] of each page of the Madani mushaf (page n = index n-1). Built by scripts/build-mushaf.py.\n')
        f.write('export const PAGE_FIRST = ' + json.dumps(first, separators=(',', ':')) + ';\n')
    print(f'604 pages, {seen_words} words ({checked_words[0]} matched word by word); fonts {total_font / 1e6:.1f} MB → {os.path.relpath(OUT)}')


if __name__ == '__main__':
    main(*sys.argv[1:5])
