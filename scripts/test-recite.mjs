// The recitation check (src/recite/): normalisation of the Uthmani text and of what was heard,
// and the alignment that marks each word (read, read differently, left out, skipped ayah,
// repeated and fixed). The heard text is written the way a listener spells it (plain Arabic).
//   node --test scripts/test-recite.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { normRecite, stripBasmala } from '../src/recite/normalize.js';
import { buildExpected, createSession, feed, finish, summary } from '../src/recite/align.js';

const root = resolve(import.meta.dirname, '..');
const MUSHAF = JSON.parse(readFileSync(resolve(root, 'scripts/seo-data/quran-uthmani-hafs.json'), 'utf8'));
const ayat = (s, a, b = a) => Array.from({ length: b - a + 1 }, (_, i) => ({ s, a: a + i, text: MUSHAF[s - 1][a + i - 1] }));
const states = (sess) => sess.st.join(' ');
const textOf = (sess, state) => sess.words.filter((_, k) => sess.st[k] === state).map((w) => normRecite(w.text));

test('normalisation: Uthmani spelling meets plain spelling', () => {
  assert.equal(normRecite('ٱلرَّحۡمَٰنِ'), 'الرحمان');
  assert.equal(normRecite('ٱلصَّلَوٰةَ'), 'الصلاه');
  assert.equal(normRecite('يَٰٓأَيُّهَا'), 'ياايها');
  assert.equal(normRecite('عَلَىٰ'), 'علي');
  assert.equal(normRecite('ءَامَنُواْ'), 'امنوا');
  assert.equal(normRecite('هُدࣰى'), 'هدي');
  assert.equal(normRecite('السَّماءِ'), 'السما');
  assert.equal(normRecite('قُلْ: هُوَ ٱللَّهُ ، أَحَدٌ'), 'قل هو الله احد');
  assert.equal(stripBasmala('بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ الٓمٓ', 2, 1), 'الٓمٓ');
  assert.equal(stripBasmala('بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ', 1, 1), 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ');
});

test('al-Fatiha read right, in several breaths', () => {
  const sess = createSession(buildExpected(ayat(1, 1, 7)));
  for (const piece of [
    'بسم الله الرحمن الرحيم', 'الحمد لله رب العالمين', 'الرحمن الرحيم', 'مالك يوم الدين',
    'إياك نعبد وإياك نستعين', 'اهدنا الصراط المستقيم',
    'صراط الذين أنعمت عليهم غير المغضوب عليهم ولا الضالين',
  ]) assert.equal(feed(sess, piece).status, 'ok', piece);
  assert.ok(sess.st.every((s) => s === 'ok'), states(sess));
  const sum = summary(sess);
  assert.equal(sum.accuracy, 100);
  assert.equal(sum.mistakes.length, 0);
});

test('isti\'adha before the recitation is not a mistake', () => {
  const sess = createSession(buildExpected(ayat(112, 1, 4)));
  feed(sess, 'أعوذ بالله من الشيطان الرجيم قل هو الله أحد');
  feed(sess, 'الله الصمد لم يلد ولم يولد ولم يكن له كفوا أحد');
  assert.ok(sess.st.every((s) => s === 'ok'), states(sess));
});

test('a wrong word and a left-out word', () => {
  const sess = createSession(buildExpected(ayat(112, 1, 4)));
  feed(sess, 'قل هو الله أحد الله الصمد');
  feed(sess, 'لم يلد ولم يولد ولم يكن له شريك أحد');   // «كفوا» read as «شريك»
  assert.deepEqual(textOf(sess, 'wrong'), ['كفوا']);
  const sess2 = createSession(buildExpected(ayat(112, 1, 4)));
  feed(sess2, 'قل هو الله أحد الله الصمد لم يلد ولم يولد');
  feed(sess2, 'ولم يكن كفوا أحد');                        // «له» left out
  assert.deepEqual(textOf(sess2, 'missed'), ['له']);
  const sum = summary(sess2);
  assert.equal(sum.missed, 1);
  assert.equal(sum.mistakes[0].a, 4);
});

test('a skipped ayah is marked as skipped', () => {
  const sess = createSession(buildExpected(ayat(114, 1, 6)));
  feed(sess, 'قل أعوذ برب الناس ملك الناس');
  feed(sess, 'من شر الوسواس الخناس');                   // ayah 3 «إله الناس» skipped
  feed(sess, 'الذي يوسوس في صدور الناس من الجنة والناس');
  assert.deepEqual(textOf(sess, 'missed'), ['الاه', 'الناس']);
  const sum = summary(sess);
  assert.equal(sum.mistakes.length, 1);
  assert.equal(sum.mistakes[0].a, 3);
  assert.equal(sum.mistakes[0].skipped, true);
});

test('going back to repeat: no new mistakes, a wrong word read again is fixed', () => {
  const sess = createSession(buildExpected(ayat(112, 1, 4)));
  feed(sess, 'قل هو الله أحد الله الصمد لم يلد ولم يولد');
  const r = feed(sess, 'الله الصمد لم يلد ولم يولد');      // repeated
  assert.equal(r.status, 'repeat');
  assert.ok(sess.st.slice(0, sess.pos).every((s) => s === 'ok'));
  feed(sess, 'ولم يكن له شريك أحد');
  assert.deepEqual(textOf(sess, 'wrong'), ['كفوا']);
  feed(sess, 'ولم يكن له كفوا أحد');                       // read again, right
  assert.deepEqual(textOf(sess, 'wrong'), []);
  assert.deepEqual(textOf(sess, 'fixed'), ['كفوا']);
  assert.equal(summary(sess).accuracy, 100);
});

test('the basmala before a surah is optional', () => {
  const withB = createSession(buildExpected(ayat(112, 1, 4), { basmala: true }));
  feed(withB, 'بسم الله الرحمن الرحيم قل هو الله أحد');
  assert.ok(withB.st.slice(0, 8).every((s) => s === 'ok'), states(withB));
  const without = createSession(buildExpected(ayat(112, 1, 4), { basmala: true }));
  feed(without, 'قل هو الله أحد');
  assert.deepEqual(without.st.slice(0, 4), ['skip', 'skip', 'skip', 'skip']);
  assert.equal(summary(without).mistakes.length, 0);
});

test('Uthmani words split or joined differently still match (يا أيها الناس)', () => {
  const sess = createSession(buildExpected(ayat(2, 21)));
  feed(sess, 'يا أيها الناس اعبدوا ربكم الذي خلقكم والذين من قبلكم لعلكم تتقون');
  assert.ok(sess.st.every((s) => s === 'ok'), states(sess));
});

test('long ayah with tashkeel-heavy Uthmani spelling (al-Baqarah 3–4)', () => {
  const sess = createSession(buildExpected(ayat(2, 3, 4)));
  feed(sess, 'الذين يؤمنون بالغيب ويقيمون الصلاة ومما رزقناهم ينفقون');
  feed(sess, 'والذين يؤمنون بما أنزل إليك وما أنزل من قبلك وبالآخرة هم يوقنون');
  assert.ok(sess.st.every((s) => s === 'ok'), states(sess));
});

test('noise that matches nothing is ignored', () => {
  const sess = createSession(buildExpected(ayat(112, 1, 4)));
  assert.equal(feed(sess, 'شكرا لكم على المشاهدة').status, 'unclear');
  assert.equal(sess.pos, 0);
  assert.ok(sess.st.every((s) => s === 'pending'));
  assert.equal(feed(sess, '').status, 'empty');
});

test('a piece that stops mid-word leaves that word for the next piece', () => {
  const sess = createSession(buildExpected(ayat(1, 2)));
  feed(sess, 'الحمد لله رب العا');
  assert.deepEqual(sess.st, ['ok', 'ok', 'ok', 'pending']);
  feed(sess, 'العالمين');
  assert.deepEqual(sess.st, ['ok', 'ok', 'ok', 'ok']);
});

test('finish marks what was not reached only when asked', () => {
  const sess = createSession(buildExpected(ayat(112, 1, 4)));
  feed(sess, 'قل هو الله أحد');
  finish(sess);
  assert.equal(summary(sess).reached, 4);
  finish(sess, { markRest: true });
  assert.equal(summary(sess).missed, sess.words.length - 4);
});

test('repeated phrases (ar-Rahman) do not jump ahead', () => {
  const sess = createSession(buildExpected(ayat(55, 13, 16)));
  feed(sess, 'فبأي آلاء ربكما تكذبان');
  feed(sess, 'خلق الإنسان من صلصال كالفخار');
  feed(sess, 'وخلق الجان من مارج من نار');
  feed(sess, 'فبأي آلاء ربكما تكذبان');
  assert.ok(sess.st.every((s) => s === 'ok'), states(sess));
});
