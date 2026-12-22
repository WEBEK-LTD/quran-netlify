#!/usr/bin/env python3
"""Builds src/data/hisn.json: the whole of «حصن المسلم» (Sa'id al-Qahtani) for the adhkar page.

Source text, chapter order and repeat counts: the book's own site (hisnmuslim.com), as collected
in github.com/YousefAsalya/Islamic-Pro-azkar-API (MIT), data/ar.json — 132 chapters, 267 adhkar.
Chapter titles in the other languages: scripts/hisn-titles.tsv (written for this app).
Only the Arabic text is used; the admins (a sheikh) can correct any of it from the dashboard
(content kind 'hisn'), and the site merges those corrections over this file.

    python3 scripts/build-hisn.py path/to/Islamic-Pro-azkar-API/data/ar.json
"""
import json, re, sys, unicodedata, os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'src', 'data', 'hisn.json')

# Sections of the index (the book's own order, grouped by occasion)
R = lambda a, b: list(range(a, b + 1))
GROUPS = [
    ('day',      R(1, 11)),
    ('prayer',   R(12, 26)),
    ('night',    R(27, 33)),
    ('hardship', R(34, 46) + [128]),
    ('family',   R(47, 60)),
    ('nature',   R(61, 67)),
    ('food',     R(68, 76)),
    ('people',   R(77, 94) + [106] + R(108, 114) + R(122, 127)),
    ('travel',   R(95, 105)),
    ('hajj',     R(115, 121)),
    ('virtue',   [107] + R(129, 132)),
]

# Arabic titles that carry typos or stray marks in the source
TITLE_FIX = {
    2: 'دعاء لُبس الثوب', 3: 'دعاء لُبس الثوب الجديد', 47: 'تهنئة المولود له وجوابه',
    84: 'ما يقال في المجلس', 85: 'كفارة المجلس', 104: 'الدعاء إذا نزل منزلًا في سفر أو غيره',
    110: 'الدعاء عند سماع صياح الديك ونهيق الحمار', 115: 'كيف يلبي المحرم في الحج أو العمرة؟',
    131: 'كيف كان النبي ﷺ يسبح؟', 107: 'فضل الصلاة على النبي ﷺ',
}

PRES = re.compile('[\uFB50-\uFDF9\uFE70-\uFEFF]')   # Arabic presentation forms (not ﷺ U+FDFA)


def clean(s):
    s = PRES.sub(lambda m: unicodedata.normalize('NFKC', m.group(0)), s)
    s = s.replace('\u00a0', ' ').replace('\u200f', '').replace('\u200e', '')
    s = re.sub(r'\s+([،,.:؛])', r'\1', s)
    s = re.sub(r'[ \t]+', ' ', s)
    s = re.sub(r' ?\n ?', '\n', s)
    return s.strip()


def main(src):
    data = json.load(open(src, encoding='utf-8'))
    titles = {}
    with open(os.path.join(HERE, 'hisn-titles.tsv'), encoding='utf-8') as f:
        head = f.readline().rstrip('\n').split('\t')
        for line in f:
            row = line.rstrip('\n').split('\t')
            if len(row) == len(head):
                titles[int(row[0])] = dict(zip(head[1:], row[1:]))
    chapters = []
    for c in sorted(data, key=lambda c: c['id']):
        n = c['id']
        t = {'ar': TITLE_FIX.get(n, clean(c['category']))}
        t.update(titles[n])
        items = []
        for x in c['array']:
            text = clean(x['text'])
            if not text:
                continue
            cnt = x.get('count')
            items.append({'ar': text, 'count': cnt if isinstance(cnt, int) and cnt > 0 else 1})
        chapters.append({'n': n, 'title': t, 'items': items})
    grouped = sorted(n for _, ns in GROUPS for n in ns)
    assert grouped == [c['n'] for c in chapters], 'every chapter in exactly one section'
    out = {'groups': [{'id': g, 'chapters': ns} for g, ns in GROUPS], 'chapters': chapters}
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print(f'{len(chapters)} chapters, {sum(len(c["items"]) for c in chapters)} adhkar → {os.path.relpath(OUT)}')


if __name__ == '__main__':
    main(sys.argv[1])
