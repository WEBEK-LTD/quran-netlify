#!/usr/bin/env python3
"""Builds the other printed mushafs for the reader's «صفحة كاملة» view: the Turkish (Diyanet) mushaf, the
Indo-Pak 13-line mushaf (Taj Company layout), and the Warsh and Qalun mushafs of the King Fahd Complex.
Each is page for page as printed.

Output, per edition (turkish, indopak, warsh, qalun):
    public/mushaf/<ed>/p001.json …   one page: {p, w, l: [line…]} lines in the same shape as the Madani pages,
                                     w = natural width of the page's widest line, in font sizes
        line = {t:'s', s:<surah>} | {t:'b'} | {t:'e'} (empty)
             | {t:'a', c:<1 centred>, x:'<words>', k:[[s, a, n]…]}   n = space-separated words of that ayah
    public/mushaf/<ed>/font.*        the edition's font (one font for every page). The Complex's fonts are
                                     copied exactly as published (their licence allows passing them on, not
                                     changing them); Scheherazade New (OFL) is converted to woff2.
    src/mushaf/editions/<ed>.js      PAGES, LINES, LINE_EM, FONT, the first ayah and the juz of every page,
                                     the usual line width (em), the basmala as the mushaf writes it

What is exact and what is not:
  - Indo-Pak: the words of every line are the print's (the layout data was corrected against the print).
    The letters are the Complex's Nastaleeq font, not the katib's own hand.
  - Warsh, Qalun: the words of every page and the line every ayah starts and ends on come from the
    Complex's own data. Where an ayah's words break between two lines is computed: the words are measured
    in the edition's font and shared out so the lines are as even as possible (lines balanced like a
    print, but the break can be a word off the printed one).
  - Turkish: the words of every page are Diyanet's. Diyanet publishes no line data, so the page's 15
    lines are computed the same way (surah titles and the besmele take a line each).

Sources (data only):
  - github.com/thetruetruth/quran-data-kfgqpc: warsh/data/warshData_v10.json, warsh/font/warsh.10.ttf,
    qaloon/data/QaloonData_v10.json, qaloon/font/qaloon.10.ttf (KFGQPC, fonts.qurancomplex.gov.sa).
  - github.com/alperenugus/Kuran (CC BY 4.0): kuran.json (Diyanet İşleri Başkanlığı's mushaf, page data).
  - Scheherazade New (SIL, OFL 1.1) for the Turkish text: ScheherazadeNew-Regular.ttf.
  - github.com/owaismai/open-13-line-mushaf (CC BY 4.0; base layout QUL «Indopak 13 lines - Taj company»):
    data/taj13/*.json, the words of every line.
  - github.com/fawazahmed0/quran-api: editions/ara-qurannastaleeqn.json (the Complex's Nastaleeq text,
    version 10) and fonts/hafs-nastaleeq-ver10-org.otf (KFGQPC Nastaleeq).

    pip install uharfbuzz fonttools brotli
    python3 -I scripts/build-mushaf-editions.py KFGQPC_DIR KURAN_DIR SCHEHERAZADE_TTF TAJ13_DIR NASTALEEQ_JSON NASTALEEQ_FONT
"""
import json, os, sys, unicodedata
import uharfbuzz as hb
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
LINES = 15


class Shaper:
    """Natural width of a word in the edition's font, in font sizes (em)."""
    def __init__(self, path):
        blob = hb.Blob.from_file_path(path)
        face = hb.Face(blob)
        self.font = hb.Font(face)
        self.upem = face.upem
        self.cache = {}
        self.space = self.width(' ')

    def width(self, s):
        w = self.cache.get(s)
        if w is None:
            buf = hb.Buffer()
            buf.add_str(s)
            buf.guess_segment_properties()
            hb.shape(self.font, buf, {})
            w = self.cache[s] = sum(p.x_advance for p in buf.glyph_positions) / self.upem
        return w


def balance(widths, space, nlines, fixed=None):
    """Split words (their widths) into exactly nlines lines, as even as possible.
    fixed: {word index: line index} words that must be on a given line.
    → list of (first, end) word ranges, one per line."""
    n = len(widths)
    if nlines < 1 or nlines > n:
        raise ValueError(f'{n} words cannot fill {nlines} lines')
    fixed = fixed or {}
    pre = [0.0]
    for x in widths:
        pre.append(pre[-1] + x)
    lw = lambda i, k: pre[k] - pre[i] + space * (k - i - 1)
    target = (pre[n] + space * (n - nlines)) / nlines
    INF = float('inf')
    dp = [[INF] * (nlines + 1) for _ in range(n + 1)]
    back = [[-1] * (nlines + 1) for _ in range(n + 1)]
    dp[0][0] = 0.0
    for j in range(1, nlines + 1):
        for k in range(j, n - (nlines - j) + 1):
            best, arg = INF, -1
            for i in range(k - 1, j - 2, -1):
                # words i..k-1 on line j-1: stop once a word pinned to another line would be on it
                if fixed.get(i, j - 1) != j - 1:
                    break
                if dp[i][j - 1] == INF:
                    continue
                c = dp[i][j - 1] + (target - lw(i, k)) ** 2
                if c < best:
                    best, arg = c, i
            dp[k][j], back[k][j] = best, arg
    if dp[n][nlines] == INF:
        raise ValueError('no way to place the words on these lines')
    out, k = [], n
    for j in range(nlines, 0, -1):
        i = back[k][j]
        out.append((i, k))
        k = i
    return out[::-1]


def line_entry(words, centred=False):
    """words: [(s, a, text)] → an ayah line"""
    keys = []
    for s, a, _ in words:
        if keys and keys[-1][0] == s and keys[-1][1] == a:
            keys[-1][2] += 1
        else:
            keys.append([s, a, 1])
    e = {'t': 'a', 'x': ' '.join(w[2] for w in words), 'k': keys}
    if centred:
        e['c'] = 1
    return e


# ── Warsh, Qalun (KFGQPC) ──
def build_kfgqpc(records, shaper, has_basmala):
    """records: KFGQPC rows → {page: [line…]}"""
    G = lambda page, line: (page - 1) * LINES + (line - 1)
    words, ayahs = [], []          # words: (s, a, text, width); ayahs: (first word, last word, gstart, gend)
    for r in records:
        pages = [int(x) for x in str(r['page']).replace('–', '-').split('-')]
        gs, ge = G(pages[0], r['line_start']), G(pages[-1], r['line_end'])
        text = r['aya_text'].replace('\u200f', '').strip()
        toks = [t for t in text.split(' ') if t]
        i0 = len(words)
        for t in toks:
            words.append((r['sura_no'], r['aya_no'], t, shaper.width(t)))
        ayahs.append((i0, len(words) - 1, gs, ge))
    total_pages = max(a[3] for a in ayahs) // LINES + 1
    glines = {}                    # global line → ('a', [word idx]) | ('s', surah) | ('b',)
    # chains of ayahs that share lines are laid out together
    chains, cur = [], [ayahs[0]]
    for a in ayahs[1:]:
        if a[2] > cur[-1][3]:
            chains.append(cur)
            cur = [a]
        else:
            cur.append(a)
    chains.append(cur)
    for ch in chains:
        w0, w1 = ch[0][0], ch[-1][1]
        g0, g1 = ch[0][2], ch[-1][3]
        fixed = {}
        for (a, z, gs, ge) in ch:
            fixed[a - w0] = gs - g0
            fixed[z - w0] = ge - g0
        ranges = balance([words[q][3] for q in range(w0, w1 + 1)], shaper.space, g1 - g0 + 1, fixed)
        for j, (i, k) in enumerate(ranges):
            glines[g0 + j] = ('a', list(range(w0 + i, w0 + k)))
    # surah titles and basmalas: the free lines just before a surah's first ayah
    for (a, z, gs, ge) in ayahs:
        s, n = words[a][0], words[a][1]
        if n != 1:
            continue
        need = [('b',), ('s', s)] if has_basmala(s) else [('s', s)]
        g = gs - 1
        for item in need:
            if g < 0 or g in glines:
                raise ValueError(f'no free line for the title of surah {s}')
            glines[g] = item
            g -= 1
    pages = {}
    for p in range(1, total_pages + 1):
        out = []
        for line in range(LINES):
            g = G(p, line + 1)
            it = glines.get(g)
            if it is None:
                out.append({'t': 'e'})
            elif it[0] == 's':
                out.append({'t': 's', 's': it[1]})
            elif it[0] == 'b':
                out.append({'t': 'b'})
            else:
                out.append(line_entry([words[q][:3] for q in it[1]], centred=p <= 2))
        while out and out[-1]['t'] == 'e':
            out.pop()
        pages[p] = out
    return pages, words


# ── Turkish (Diyanet) ──
AR_DIGITS = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')


def build_turkish(kuran, shaper):
    surahs = {s['number']: s for s in kuran['surahs']}
    by_page = {}
    for s in kuran['surahs']:
        for a in s['ayahs']:
            by_page.setdefault(a['page'], []).append((s['number'], a))
    pages, all_words = {}, []
    for p in sorted(by_page):
        items = by_page[p]
        # segments: runs of one surah; a segment that opens its surah gets the title (+ besmele)
        segs = []
        for s, a in items:
            if not segs or segs[-1]['s'] != s:
                segs.append({'s': s, 'opens': a['ayah'] == 1, 'words': []})
            toks = [t for t in a['text_unicode'].split(' ') if t]
            mark = '\u00a0\u06dd' + str(a['ayah']).translate(AR_DIGITS)
            if a.get('sajda'):
                mark += '\u00a0\u06e9'
            toks[-1] += mark
            for t in toks:
                segs[-1]['words'].append((s, a['ayah'], t, shaper.width(t)))
        heads = 0
        for g in segs:
            if g['opens']:
                g['head'] = [('s',)] + ([('b',)] if surahs[g['s']]['besmele'] else [])
                heads += len(g['head'])
            else:
                g['head'] = []
        centred = p <= 2
        if p == 1:
            text_lines = 7
        elif p == 2:
            text_lines = 6
        else:
            text_lines = LINES - heads
        # share the text lines out between the segments by their width
        tot = [sum(w[3] for w in g['words']) + shaper.space * (len(g['words']) - 1) for g in segs]
        alloc = [1] * len(segs)
        for _ in range(text_lines - len(segs)):
            j = max(range(len(segs)), key=lambda q: tot[q] / alloc[q] if alloc[q] < len(segs[q]['words']) else -1)
            alloc[j] += 1
        out = []
        for g, m in zip(segs, alloc):
            for h in g['head']:
                out.append({'t': 's', 's': g['s']} if h[0] == 's' else {'t': 'b'})
            ranges = balance([w[3] for w in g['words']], shaper.space, m)
            for i, k in ranges:
                out.append(line_entry([w[:3] for w in g['words'][i:k]], centred=centred))
        if not centred and len(out) != LINES:
            raise ValueError(f'turkish page {p}: {len(out)} lines')
        pages[p] = out
        all_words += [w for g in segs for w in g['words']]
    return pages, all_words


# ── Indo-Pak, 13 lines (Taj Company) ──
LINE_NAS = 2.2   # Nastaleeq stands taller than Naskh: more room between lines


def is_word(t):
    """A token with a letter (not only an ayah number or the font's private waqf marks)."""
    return any(unicodedata.category(c) == 'Lo' and not (0xE000 <= ord(c) <= 0xF8FF or 0xFB50 <= ord(c) <= 0xFDFF)
               and not '\u0660' <= c <= '\u0669' for c in t)


def build_taj13(taj, nas, shaper):
    """Lines and which words are on them: the Taj 13-line layout (word ids surah:ayah:word, corrected
    against the print). Words: the KFGQPC Nastaleeq text, the font's own encoding; the ayah's n-th word
    goes where the layout puts its n-th word. In the 22 ayahs where the two texts split words differently,
    the ayah's words are shared between its lines in the layout's proportion."""
    words = {}
    for r in nas:
        toks = []
        for t in r['text'].split(' '):
            if not t:
                continue
            if toks and not is_word(t):
                toks[-1] += '\u00a0' + t      # an ayah number or a mark keeps to its word
            else:
                toks.append(t)
        words[(r['chapter'], r['verse'])] = toks
    # where each ayah's layout words are: [(page, line, count)]
    spots = {}
    for p in sorted(taj):
        for l in taj[p]['lines']:
            if l['type'] != 'ayah':
                continue
            for w in l.get('words') or []:
                if w['kind'] != 'word':
                    continue
                key = (w['surah'], w['ayah'])
                sp = spots.setdefault(key, [])
                if sp and sp[-1][0] == p and sp[-1][1] == l['line']:
                    sp[-1][2] += 1
                else:
                    sp.append([p, l['line'], 0 + 1])
    share = {}   # (page, line) → [(s, a, [tokens])]
    for key, sp in spots.items():
        toks = words[key]
        total = sum(c for _, _, c in sp)
        if total == len(toks):
            counts = [c for _, _, c in sp]
        else:   # split between the lines in the same proportion, every line keeping at least one word
            counts, used = [], 0
            for i, (_, _, c) in enumerate(sp):
                left = len(sp) - i - 1
                n = len(toks) - used - left if i == len(sp) - 1 else max(1, min(len(toks) - used - left, round(c * len(toks) / total)))
                counts.append(n)
                used += n
        at = 0
        for (p, line, _), n in zip(sp, counts):
            share.setdefault((p, line), []).append((key[0], key[1], toks[at:at + n]))
            at += n
    pages = {}
    for p in sorted(taj):
        out = []
        for l in sorted(taj[p]['lines'], key=lambda x: x['line']):
            while len(out) < l['line'] - 1:
                out.append({'t': 'e'})
            if l['type'] == 'surah_name':
                out.append({'t': 's', 's': l['surah']})
            elif l['type'] == 'basmallah':
                out.append({'t': 'b'})
            else:
                ws = [(s, a, t) for s, a, ts in share.get((p, l['line']), []) for t in ts]
                out.append(line_entry(ws, centred=bool(l['centered'])) if ws else {'t': 'e'})
        pages[p] = out
    return pages


# ── output ──
def page_width(lines, shaper):
    """Natural width (em) of the page's widest line."""
    w = 0.0
    for l in lines:
        if l['t'] == 'a':
            toks = l['x'].split(' ')
            w = max(w, sum(shaper.width(t) for t in toks) + shaper.space * (len(toks) - 1))
    return round(w + 0.005, 2)


def write(ed, pages, font_src, juz_of, shaper, note, basmala, convert=False, lines=LINES, line_em=1.75):
    out = os.path.join(ROOT, 'public', 'mushaf', ed)
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if f.endswith('.json'):
            os.remove(os.path.join(out, f))
    first, juz, widths = [], [], []
    for p in sorted(pages):
        w = page_width(pages[p], shaper)
        widths.append(w)
        with open(os.path.join(out, f'p{p:03d}.json'), 'w', encoding='utf-8') as f:
            json.dump({'p': p, 'w': w, 'l': pages[p]}, f, ensure_ascii=False, separators=(',', ':'))
        k = next(l['k'][0] for l in pages[p] if l['t'] == 'a')
        first.append([k[0], k[1]])
        juz.append(juz_of(p))
    for f in os.listdir(out):
        if f.startswith('font.'):
            os.remove(os.path.join(out, f))
    if convert:
        font_name = 'font.woff2'
        f = TTFont(font_src)
        f.flavor = 'woff2'
        f.save(os.path.join(out, font_name))
    else:
        # the Complex's fonts may be used and passed on, not changed: the file goes out exactly as published
        font_name = 'font' + os.path.splitext(font_src)[1]
        with open(font_src, 'rb') as a, open(os.path.join(out, font_name), 'wb') as b:
            b.write(a.read())
    ws = sorted(widths[2:])
    ref = ws[len(ws) * 85 // 100]   # most pages are set at one size; the densest ones a little smaller
    print(f'{ed}: {len(pages)} pages; widest line per page (em): 85% {ref:.2f}, largest {ws[-1]:.2f}')
    js = os.path.join(ROOT, 'src', 'mushaf', 'editions', f'{ed}.js')
    os.makedirs(os.path.dirname(js), exist_ok=True)
    with open(js, 'w', encoding='utf-8') as f:
        f.write(f'// {note} Built by scripts/build-mushaf-editions.py.\n')
        f.write(f'export const PAGES = {len(pages)};\n')
        f.write(f'export const LINES = {lines};        // lines a page\n')
        f.write(f'export const LINE_EM = {line_em};    // line height, in font sizes\n')
        f.write(f"export const FONT = '{font_name}';\n")
        f.write(f'// A page is set at the size that fits a line this wide (font sizes); a page whose widest line\n')
        f.write(f'// is wider (its "w") is set smaller so that it fits.\n')
        f.write(f'export const WIDTH_EM = {ref:.2f};\n')
        f.write('// First ayah [surah, ayah] of each page (page n = index n-1), in this edition\'s own ayah count.\n')
        f.write('export const PAGE_FIRST = ' + json.dumps(first, separators=(',', ':')) + ';\n')
        f.write('export const PAGE_JUZ = ' + json.dumps(juz, separators=(',', ':')) + ';\n')
        f.write('export const BASMALA = ' + json.dumps(basmala, ensure_ascii=False) + ';\n')


def main(kfg_dir, kuran_dir, sch_ttf, taj_dir, nas_json, nas_font):
    # Warsh and Qalun: the basmala heads every surah but at-Tawba (al-Fatiha's is not counted as an ayah)
    basm = lambda s: s != 9
    for ed, data, font, note in (
        ('warsh', 'warsh/data/warshData_v10.json', 'warsh/font/warsh.10', 'The Warsh mushaf (KFGQPC).'),
        ('qalun', 'qaloon/data/QaloonData_v10.json', 'qaloon/font/qaloon.10', 'The Qalun mushaf (KFGQPC).'),
    ):
        recs = json.load(open(os.path.join(kfg_dir, data), encoding='utf-8-sig'))
        # the basmala as this riwaya writes it: from an-Naml 30, where it is part of the ayah
        n30 = next(r['aya_text'] for r in recs if r['sura_no'] == 27 and r['aya_no'] == 30)
        basmala = n30[n30.index('بِسْمِ'):].split('\u00a0')[0].strip()
        sh = Shaper(os.path.join(kfg_dir, font + '.ttf'))
        pages, _ = build_kfgqpc(recs, sh, basm)
        jz = {}
        for r in recs:
            p0 = int(str(r['page']).replace('–', '-').split('-')[0])
            jz.setdefault(p0, r['jozz'])
        last = [1]
        def juz_of(p, jz=jz, last=last):
            if p in jz:
                last[0] = jz[p]
            return last[0]
        write(ed, pages, os.path.join(kfg_dir, font + '.ttf'), juz_of, sh, note, basmala)
    kuran = json.load(open(os.path.join(kuran_dir, 'kuran.json'), encoding='utf-8'))
    sh = Shaper(sch_ttf)
    pages, _ = build_turkish(kuran, sh)
    pj = {}
    for s in kuran['surahs']:
        for a in s['ayahs']:
            pj.setdefault(a['page'], a['juz'])
    write('turkish', pages, sch_ttf, lambda p: pj[p], sh,
          'The Turkish mushaf (Diyanet İşleri Başkanlığı), data CC BY 4.0 github.com/alperenugus/Kuran.',
          kuran['surahs'][0]['ayahs'][0]['text_unicode'], convert=True)
    # Indo-Pak, 13 lines (Taj Company / Waterval print)
    taj = {}
    for f in sorted(os.listdir(taj_dir)):
        if f.endswith('.json'):
            d = json.load(open(os.path.join(taj_dir, f), encoding='utf-8'))
            taj[d['page']] = d
    nas = json.load(open(nas_json, encoding='utf-8'))['quran']
    sh = Shaper(nas_font)
    pages = build_taj13(taj, nas, sh)
    basmala = nas[0]['text'].rstrip('٠١٢٣٤٥٦٧٨٩ ').strip()
    write('indopak', pages, nas_font, lambda p: taj[p]['juz'], sh,
          'The Indo-Pak 13-line mushaf (Taj Company layout, github.com/owaismai/open-13-line-mushaf, CC BY 4.0) '
          'in the KFGQPC Nastaleeq script.', basmala, lines=13, line_em=LINE_NAS)


if __name__ == '__main__':
    if len(sys.argv) != 7:
        sys.exit(__doc__)
    main(*sys.argv[1:])
