// ─── Quiz: end of round ─────────────────────────────────────────────────────
// Stars, points, new badges and every answer with the right one, its explanation
// and source. Sharing uses the system share sheet (or copies the text).
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/ornaments/Ornaments';
import { num } from '../../l10n';
import { confetti } from '../../quiz/fx';
import { CountUp, LEVEL_LABEL, Medal, Rich, SourceLine, Stars, optionText, pickText, promptText } from './shared';
import styles from '../QuizPage.module.css';

export default function Summary({ tr, result, title, onAgain, onHub }) {
  const { answers = [], score = 0, stars = 0, newBadges = [], unlocked = null, best = 0, streak = null, extra = null } = result;
  const right = answers.filter(a => a.ok).length;
  const [copied, setCopied] = useState(false);
  const head = useRef(null);
  const lang = tr.lang;

  useEffect(() => {
    head.current?.focus({ preventScroll: false });
    if (stars >= 2) setTimeout(() => confetti({ count: 90 }), 350);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const shareText = tr('حصلت على {s} نقطة ({r} من {n}) في «{t}» على نور القرآن', { s: num(score), r: num(right), n: num(answers.length), t: title });
  const share = async () => {
    const url = 'https://nuralquran.net/quiz';
    try {
      if (navigator.share) { await navigator.share({ title: tr('مسابقات إسلامية'), text: shareText, url }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${shareText}\n${url}`); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch {}
  };

  return (
    <section className={styles.summary} aria-labelledby="qz-sum">
      <div className={`nq-card ${styles.sumCard}`}>
        <h2 id="qz-sum" ref={head} tabIndex={-1} className={styles.sumTitle}>
          {stars === 3 ? tr('ما شاء الله! نتيجة كاملة') : stars === 2 ? tr('أحسنت!') : stars === 1 ? tr('بداية طيبة') : tr('حاول مرة أخرى')}
        </h2>
        <Stars n={stars} size={52} />
        <div className={styles.sumStats}>
          <div><CountUp value={score} className={styles.sumBig} /><span>{tr('نقطة')}</span></div>
          <div><b className={styles.sumBig}>{num(right)}/{num(answers.length)}</b><span>{tr('إجابات صحيحة')}</span></div>
          {best > 0 && <div><b className={styles.sumBig}>{num(best)}</b><span>{tr('أفضل نتيجة')}</span></div>}
          {streak && <div><b className={styles.sumBig}>{num(streak)}</b><span>{tr('أيام متتالية')}</span></div>}
        </div>
        {extra}
        {unlocked && <p className={`nq-pill on ${styles.unlock}`}><Icon name="lock" /> {tr('فُتح المستوى «{l}»', { l: tr(LEVEL_LABEL[unlocked] || String(unlocked)) })}</p>}
        {newBadges.length > 0 && (
          <div className={styles.newBadges} role="status">
            <p className={styles.sumSub}>{tr('وسام جديد!')}</p>
            <ul>
              {newBadges.map(b => (
                <li key={b.id} className={styles.badgeNew}><Medal icon={b.icon} on size={72} /><b>{tr(b.title)}</b><span>{tr(b.desc)}</span></li>
              ))}
            </ul>
          </div>
        )}
        <div className={styles.sumActs}>
          {onAgain && <button type="button" className="nq-btn gold" onClick={onAgain}><Icon name="repeat" /> {tr('العب مرة أخرى')}</button>}
          <button type="button" className={`nq-btn ${onAgain ? 'ghost' : 'gold'}`} onClick={share}><Icon name="share" /> {copied ? tr('تم النسخ') : tr('مشاركة النتيجة')}</button>
          <button type="button" className="nq-btn ghost" onClick={onHub}><Icon name="grid" /> {tr('كل المسابقات')}</button>
        </div>
      </div>

      {answers.length > 0 && (
        <div className={styles.review}>
          <h3 className={styles.revTitle}><Icon name="list" /> {tr('مراجعة الإجابات')}</h3>
          <ol className={styles.revList}>
            {answers.map(({ q, ok, chosen }, i) => (
              <li key={q.id + i} className={`nq-card ${styles.revItem} ${ok ? styles.revOk : styles.revNo}`}>
                <span className={styles.revNum} aria-hidden="true">{num(i + 1)}</span>
                <div className={styles.revBody}>
                  <p className={styles.revQ}><Rich text={promptText(q, tr)} /></p>
                  <p className={styles.revA}>
                    <Icon name={ok ? 'check' : 'x'} />{' '}
                    {ok ? tr('إجابتك صحيحة') : chosen === -1 ? tr('انتهى الوقت') : <>{tr('إجابتك')}: <Rich text={optionText(q.o[chosen], tr)} /></>}
                  </p>
                  {!ok && <p className={styles.revRight}>{tr('الصحيح')}: <b><Rich text={optionText(q.o[q.a], tr)} /></b></p>}
                  <p className={styles.revX}><Rich text={pickText(q.x, lang)} /></p>
                  <SourceLine src={q.src} tr={tr} />
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
