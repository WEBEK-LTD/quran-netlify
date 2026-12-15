// The hadith section (src/hadith/core.js and the bundled data in src/data/hadith/).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  normalizeSearch, matches, dailyIndex, dayNumber, apiPath, apiUrls, CDN_BASE, RAW_BASE, translationFor,
  gradeAr, gradeKind, gradeSummary, isFeaturable, runsToList, runsCount, sectionOf, allNumbers, neighbours,
  parseNumber, splitQuoted, excerpt, cleanText, BOOK_IDS, BUNDLED, TRANSLATION_LANGS,
} from '../src/hadith/core.js';
import { DAILY_REFS } from '../src/data/hadith/daily-refs.js';
import { SECTIONS_AR } from '../src/data/hadith/sections-ar.js';

const D = p => JSON.parse(readFileSync(resolve(import.meta.dirname, '../src/data/hadith', p), 'utf8'));
const INDEX = D('index.json');

test('Arabic normalization for search', () => {
  assert.equal(normalizeSearch('إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ'), 'انما الاعمال بالنيات');
  assert.equal(normalizeSearch('الدِّينُ النَّصِيحَةُ'), 'الدين النصيحه');
  assert.equal(normalizeSearch('آمَنْتُ  بِاللَّهِ'), 'امنت بالله');
  assert.equal(normalizeSearch('عَلَى مُوسَى'), 'علي موسي');
  assert.equal(normalizeSearch('مِائَةَ، مَرَّةٍ‏.‏'), 'مايه مره');
  assert.equal(normalizeSearch('سُؤَال'), 'سوال');
  assert.equal(normalizeSearch('ـــالحمـــد'), 'الحمد');
  // the search finds a phrase written without tashkeel inside the voweled text
  const text = normalizeSearch('قَالَ رَسُولُ اللَّهِ صلى الله عليه وسلم ‏"‏ إِنَّمَا الأَعْمَالُ بِالنِّيَّةِ ‏"‏');
  assert.ok(matches(text, normalizeSearch('انما الاعمال بالنية')));
  assert.ok(matches(text, normalizeSearch('بالنيه الاعمال')), 'all words, any order');
  assert.ok(!matches(text, normalizeSearch('الصيام')));
  assert.ok(matches(normalizeSearch('Actions are judged by intentions'), normalizeSearch('INTENTIONS')));
});

test('hadith of the day: stable for each date, changes daily, covers the list', () => {
  const n = DAILY_REFS.length;
  assert.ok(n >= 60 && n <= 100, `daily list size ${n}`);
  const morning = new Date(2026, 11, 15, 0, 5), night = new Date(2026, 11, 15, 23, 55);
  assert.equal(dailyIndex(morning, n), dailyIndex(night, n));
  assert.equal(dayNumber(morning), dayNumber(night));
  assert.equal(dailyIndex(new Date(2026, 11, 15), n), dailyIndex(new Date(2026, 11, 15), n));
  const seen = new Set();
  let prev = null;
  for (let i = 0; i < n; i++) {
    const k = dailyIndex(new Date(2026, 0, 1 + i), n);
    assert.ok(k >= 0 && k < n);
    assert.notEqual(k, prev, 'neighbouring days differ');
    prev = k; seen.add(k);
  }
  assert.equal(seen.size, n, 'every hadith once per cycle');
  // a known value (the same on every device for that date)
  assert.equal(dailyIndex(new Date(2026, 11, 15), n), dailyIndex(new Date(Date.UTC(2026, 11, 15, 12)), n));
  assert.equal(dailyIndex(new Date(2027, 2, 1), 0), 0);
});

test('bundled data: every item has book, number, Arabic text and a grade field', () => {
  const ara = D('daily/ara.json');
  assert.equal(ara.length, DAILY_REFS.length);
  ara.forEach((it, i) => {
    assert.deepEqual([it.book, it.number], DAILY_REFS[i]);
    assert.ok(BOOK_IDS.includes(it.book));
    assert.ok(typeof it.number === 'number' && it.number > 0);
    assert.ok(/[؀-ۿ]/.test(it.text) && it.text.length > 40, `${it.book} ${it.number} Arabic text`);
    assert.ok(['صحيح', 'حسن'].includes(it.grade), 'daily: صحيح or حسن only');
    assert.ok(isFeaturable(it.book, []), 'daily comes from the two Sahihs');
    assert.ok(sectionOf(INDEX.books[it.book], it.number), 'number exists in the book');
  });
  for (const l of TRANSLATION_LANGS) {
    const t = D(`daily/${l}.json`);
    assert.equal(t.length, ara.length, `${l} aligned`);
    assert.ok(t.filter(Boolean).length >= ara.length - 5, `${l} mostly present`);
  }
  for (const book of BUNDLED) {
    const b = D(`${book}.json`);
    assert.equal(b.book, book);
    assert.equal(b.hadiths.length, INDEX.books[book].count);
    for (const it of b.hadiths) {
      assert.equal(it.book, book);
      assert.ok(Number.isInteger(it.number) && it.number > 0);
      assert.ok(/[؀-ۿ]/.test(it.text));
      assert.ok('grade' in it, 'grade field present');
      assert.equal(it.grade, null, 'no grade in the source → null, never invented');
      assert.equal(gradeSummary(book, it.grades).basis, 'none');
      assert.ok(it.tr && it.tr.eng, 'English translation bundled');
    }
  }
  assert.equal(D('nawawi.json').hadiths.length, 42);
});

test('index: books, counts, sections and Arabic section names', () => {
  assert.deepEqual(Object.keys(INDEX.books), BOOK_IDS);
  for (const [book, b] of Object.entries(INDEX.books)) {
    assert.ok(b.count > 0 && b.langs.includes('eng'), book);
    const total = b.sections.reduce((t, s) => t + runsCount(s[2]), 0);
    assert.equal(total, b.entries, `${book}: sections hold every hadith`);
    assert.equal(allNumbers(b).length, b.entries);
    for (const s of b.sections) if (s[0]) assert.ok(SECTIONS_AR[book][s[0]], `${book} section ${s[0]} has an Arabic title`);
  }
  assert.equal(INDEX.books.bukhari.count, 7563);
  assert.equal(INDEX.books.muslim.count, 7563);
  assert.equal(INDEX.books.nawawi.count, 42);
  assert.equal(SECTIONS_AR.bukhari[1], 'كتاب بدء الوحي');
  assert.equal(SECTIONS_AR.bukhari[97], 'كتاب التوحيد');
  assert.equal(SECTIONS_AR.muslim[56], 'كتاب التفسير');
});

test('hadith numbers: runs, sections, neighbours, parsing', () => {
  assert.deepEqual(runsToList([1, 3, 3.2, 3.2, 4, 5]), [1, 2, 3, 3.2, 4, 5]);
  assert.equal(runsCount([1, 3, 3.2, 3.2, 4, 5]), 6);
  const bk = INDEX.books.bukhari;
  assert.equal(sectionOf(bk, 1)[0], 1);
  assert.ok(sectionOf(bk, 402.2), '402.2 is in a section');
  assert.equal(sectionOf(bk, 99999), null);
  const nums = allNumbers(bk);
  assert.deepEqual(neighbours(nums, 402), { prev: 401, next: 402.2 });
  assert.deepEqual(neighbours(nums, 402.2), { prev: 402, next: 403 });
  assert.deepEqual(neighbours(nums, 1), { prev: null, next: 2 });
  assert.deepEqual(neighbours(nums, 7563), { prev: 7562, next: null });
  assert.equal(parseNumber('٤٠٢'), 402);
  assert.equal(parseNumber('402.2'), 402.2);
  assert.equal(parseNumber('۵'), 5);
  assert.equal(parseNumber('0'), null);
  assert.equal(parseNumber('1e3'), null);
  assert.equal(parseNumber('../x'), null);
});

test('CDN paths', () => {
  assert.equal(CDN_BASE, 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1');
  assert.equal(apiPath('ara', 'bukhari'), 'editions/ara-bukhari');
  assert.equal(apiPath('eng', 'muslim', { section: 3 }), 'editions/eng-muslim/sections/3');
  assert.equal(apiPath('ara', 'abudawud', { section: 0 }), 'editions/ara-abudawud/sections/0');
  assert.equal(apiPath('urd', 'tirmidhi', { hadith: 1035 }), 'editions/urd-tirmidhi/1035');
  assert.deepEqual(apiUrls('editions/ara-bukhari/1'), [
    'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-bukhari/1.min.json',
    'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-bukhari/1.json',
    'https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions/ara-bukhari/1.min.json',
  ]);
  // jsDelivr gh/<user>/<repo>@<branch>/<file> and raw/<user>/<repo>/<branch>/<file> are the same file
  assert.equal(apiUrls('x')[0].replace(CDN_BASE, ''), apiUrls('x')[2].replace(RAW_BASE, ''));
  assert.throws(() => apiPath('ara', 'bukhari', { hadith: 402.2 }), /bad hadith/, 'no per-hadith file for decimals');
  assert.throws(() => apiPath('ar', 'bukhari'));
  assert.throws(() => apiPath('ara', '../x'));
  assert.throws(() => apiPath('ara', 'bukhari', { section: -1 }));
});

test('translations: the visitor’s language, else English with a note', () => {
  const tirmidhi = INDEX.books.tirmidhi.langs;     // no French edition
  assert.equal(translationFor(tirmidhi, 'ar'), null);
  assert.deepEqual(translationFor(tirmidhi, 'tr'), { lang3: 'tur', fallback: false });
  assert.deepEqual(translationFor(tirmidhi, 'fr'), { lang3: 'eng', fallback: true });
  assert.deepEqual(translationFor(INDEX.books.nawawi.langs, 'ur'), { lang3: 'eng', fallback: true });
  assert.deepEqual(translationFor(INDEX.books.bukhari.langs, 'id'), { lang3: 'ind', fallback: false });
  assert.deepEqual(translationFor(INDEX.books.bukhari.langs, 'en'), { lang3: 'eng', fallback: false });
});

test('grades: as given, never invented', () => {
  assert.equal(gradeSummary('bukhari', []).basis, 'sahihayn');
  assert.equal(gradeSummary('muslim', undefined).basis, 'sahihayn');
  assert.equal(gradeSummary('abudawud', []).basis, 'none');
  assert.equal(gradeSummary('nasai', [{ name: 'Al-Albani', grade: '-' }]).basis, 'none');
  const g = gradeSummary('abudawud', [{ name: 'Al-Albani', grade: 'Shadh' }, { name: 'Zubair Ali Zai', grade: 'Isnaad Sahih' }]);
  assert.equal(g.basis, 'graders');
  assert.deepEqual(g.list.map(x => [x.name, x.nameAr, x.grade, x.gradeAr, x.kind]), [
    ['Al-Albani', 'الألباني', 'Shadh', 'شاذ', 'daif'],
    ['Zubair Ali Zai', 'زبير علي زئي', 'Isnaad Sahih', 'إسناده صحيح', 'sahih'],
  ]);
  assert.equal(gradeAr('Hasan Sahih'), 'حسن صحيح');
  assert.equal(gradeAr('Sahih - Agreed Upon'), 'صحيح - متفق عليه');
  assert.equal(gradeAr('Very Daif'), 'ضعيف جدًا');
  assert.equal(gradeAr('Sahih Bukhari (1023) Sahih Muslim (894)'), 'صحيح البخاري (١٠٢٣) صحيح مسلم (٨٩٤)');
  assert.equal(gradeAr('Sahih Lighairihi'), 'صحيح لغيره');
  assert.equal(gradeAr('Something Unknown'), null, 'unknown words → shown as given only');
  assert.equal(gradeAr('-'), null);
  assert.equal(gradeKind('Hasan'), 'hasan');
  assert.equal(gradeKind('Mawdu'), 'mawdu');
  assert.equal(gradeKind('Shadh, Sahih'), 'mixed');
  assert.equal(gradeKind('Maqtu'), 'other');
  assert.ok(isFeaturable('tirmidhi', [{ name: 'Al-Albani', grade: 'Hasan' }]));
  assert.ok(!isFeaturable('tirmidhi', [{ name: 'Al-Albani', grade: 'Hasan' }, { name: 'Zubair Ali Zai', grade: 'Daif' }]));
  assert.ok(!isFeaturable('nawawi', []), 'no grade → not featured');
  assert.ok(!isFeaturable('abudawud', [{ name: 'Al-Albani', grade: 'Maqtu' }]));
});

test('text: quoted words vs narration', () => {
  const t = 'حَدَّثَنَا قُتَيْبَةُ، قَالَ رَسُولُ اللَّهِ صلى الله عليه وسلم ‏"‏ لاَ تَغْضَبْ ‏"‏‏.‏';
  const parts = splitQuoted(t);
  assert.deepEqual(parts.map(p => p.quoted), [false, true, false]);
  assert.equal(parts[1].text.trim(), 'لاَ تَغْضَبْ');
  assert.equal(excerpt(t), 'لاَ تَغْضَبْ');
  assert.deepEqual(splitQuoted('بلا علامات').map(p => p.quoted), [null]);
  assert.deepEqual(splitQuoted('قال "مفتوح بلا إغلاق').map(p => p.quoted), [false, true]);
  assert.ok(excerpt('ا '.repeat(400), 100).length <= 104);
  assert.equal(cleanText('\ufeffقَالَ :  "اللهم" .  وقال ، نعم'), 'قَالَ: "اللهم". وقال، نعم');
});
