// Visitors (الزوار): who is on the site and the app — now, today or this week — each one's page, where they
// came from, country/city, web · iPhone · Android and device, with totals by country, city, source, platform and page.
import { useState } from 'react';
import { getVisitors } from '../../adminApi';
import { Icon } from '../../components/ornaments/Ornaments';
import {
  styles, useLoader, useInterval, TabHeader, SectionCard, Kpi, Pill, Ico, ErrorBox, InlineWarn, Empty, PageLoader,
  fmt, fmtFull, timeAgo,
} from './shared';
import { Place, Platform, PageName, PLATFORMS, sourceName, countryName, flag, GeoCredit } from './where';

const RANGES = [['live', 'الآن'], ['day', 'آخر ٢٤ ساعة'], ['week', 'آخر ٧ أيام']];
const RANGE_NOTE = { live: 'من فتح الموقع أو التطبيق في آخر ٥ دقائق', day: 'كل زائر مرة واحدة في آخر ٢٤ ساعة', week: 'كل زائر مرة واحدة في آخر ٧ أيام' };

function Bars({ rows, label, total }) {
  if (!rows.length) return <Empty icon="chart" text="لا توجد بيانات بعد"/>;
  const max = Math.max(...rows.map(r => r.count), 1);
  return (
    <ul className={styles.hbarList}>
      {rows.map((r, i) => (
        <li key={i} className={`${styles.hbarRow} ${styles.hbarWide}`}>
          <span className={styles.hbarLabel}>{label(r)}</span>
          <div className={styles.hbarTrack} title={`${fmtFull(r.count)} من ${fmtFull(total)}`}>
            <div className={styles.hbarFill} style={{ width: `${(r.count / max) * 100}%` }}/>
          </div>
          <b className={`${styles.hbarVal} nq-num`}>{fmtFull(r.count)}</b>
        </li>
      ))}
    </ul>
  );
}

export default function VisitorsTab() {
  const [range, setRange] = useState('live');
  const v = useLoader(() => getVisitors(range), [range]);
  useInterval(() => v.reload({ silent: true }), 30_000);
  const d = v.data;
  const items = d?.items || [];
  const total = d?.total || 0;
  const plat = Object.fromEntries((d?.by_platform || []).map(r => [r.key, r.count]));
  const countries = (d?.by_country || []).filter(r => r.key);
  const unknownCountry = (d?.by_country || []).find(r => !r.key)?.count || 0;

  return (
    <div className={styles.tabContent}>
      <TabHeader icon="globe" title="الزوار" sub="من أين يدخل الناس، وبأي جهاز، وعلى أي صفحة · يتحدّث كل ٣٠ ثانية" live/>
      <div className={styles.toolbar}>
        <div className={`nq-seg ${styles.seg}`} role="group" aria-label="المدة">
          {RANGES.map(([k, l]) => <button key={k} type="button" aria-pressed={range === k} onClick={() => setRange(k)}>{l}</button>)}
        </div>
        <span className={styles.faint}>{RANGE_NOTE[range]}</span>
      </div>

      {v.loading && !d && <PageLoader/>}
      {v.error && !d && <ErrorBox message={v.error} onRetry={() => v.reload()}/>}
      {d && <>
        {v.error && <InlineWarn text={`تعذّر التحديث: ${v.error}`}/>}
        {d.geo && !d.geo.ready && (
          <InlineWarn text="قاعدة الدول والمدن لم تُنزَّل على الخادم بعد؛ يُنزّلها الخادم وحده خلال دقائق (أو بالأمر php tools/geo-update.php). حتى ذلك الحين يظهر المكان «غير معروف»."/>
        )}
        <div className={styles.kpiGrid}>
          <Kpi icon="users" label={range === 'live' ? 'متصلون الآن' : 'زوار'} value={fmt(total)}/>
          <Kpi icon="user" label="منهم أعضاء" value={fmt(d.signed_in || 0)}/>
          <Kpi icon="globe" label={PLATFORMS.web.label} value={fmt(plat.web || 0)}/>
          <Kpi icon="phone" label={`${PLATFORMS.ios.label} · ${PLATFORMS.android.label}`} value={`${fmt(plat.ios || 0)} · ${fmt(plat.android || 0)}`}/>
        </div>

        <div className={`${styles.analyticsGrid} ${styles.visGrid}`}>
          <SectionCard icon="globe" title="الدول">
            <Bars rows={countries.slice(0, 12)} total={total}
              label={r => <><span aria-hidden="true">{flag(r.key)}</span> {countryName(r.key)}</>}/>
            {unknownCountry > 0 && <p className={styles.faint}>غير معروف: <span className="nq-num">{fmtFull(unknownCountry)}</span></p>}
          </SectionCard>
          <SectionCard icon="pin" title="المدن">
            <Bars rows={d.by_city || []} total={total}
              label={r => <><span aria-hidden="true">{flag(r.country)}</span> <bdi>{r.city}</bdi></>}/>
          </SectionCard>
          <SectionCard icon="share" title="من أين جاؤوا">
            <Bars rows={d.by_source || []} total={total} label={r => <bdi>{sourceName(r.key)}</bdi>}/>
          </SectionCard>
          <SectionCard icon="book" title="أكثر الصفحات">
            <Bars rows={(d.by_page || []).slice(0, 10)} total={total} label={r => <PageName path={r.key}/>}/>
          </SectionCard>
        </div>

        <SectionCard icon="users" title={`الزوار (${fmtFull(items.length)}${total > items.length ? ` من ${fmtFull(total)}` : ''})`}>
          {items.length === 0 ? <Empty icon="users" text={range === 'live' ? 'لا أحد على الموقع الآن' : 'لا زوار في هذه المدة'}/> : (
            <div className={styles.tableScroll}>
              <table className={`${styles.table} ${styles.logTable} ${styles.visTable}`}>
                <thead>
                  <tr>
                    <th scope="col">الزائر</th>
                    <th scope="col">المكان</th>
                    <th scope="col">الجهاز</th>
                    <th scope="col">الصفحة الآن</th>
                    <th scope="col">جاء من</th>
                    <th scope="col">الزيارة</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map(it => (
                    <tr key={it.id}>
                      <td>
                        <span className={styles.visWho}>
                          <i className={it.online ? styles.dotOn : styles.dotOff} title={it.online ? 'متصل الآن' : `آخر ظهور ${timeAgo(it.last_seen)}`} aria-hidden="true"/>
                          {it.user ? <><b>{it.user.name || '—'}</b><Pill tone="gold" icon="user">عضو</Pill></> : <span className={styles.faint}>زائر</span>}
                        </span>
                      </td>
                      <td><Place country={it.country} city={it.city} empty="غير معروف"/></td>
                      <td><Platform platform={it.platform} device={it.device}/></td>
                      <td><PageName path={it.path}/></td>
                      <td><span className={styles.mLabel}>جاء من: </span><bdi>{sourceName(it.source)}</bdi></td>
                      <td className={styles.cellMeta}>
                        <div className={styles.metaStack}>
                          <span>{it.started_at ? `بدأت ${timeAgo(it.started_at)}` : '—'}</span>
                          <span className={styles.faint}><span className="nq-num">{fmtFull(it.pages)}</span> صفحة · آخر نشاط {timeAgo(it.last_seen)}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
        <p className={styles.faint}><Ico name="info"/> «جاء من»: الموقع الذي فتح منه الزائر رابطنا (Google، Facebook…)، و«مباشر» يعني أنه كتب العنوان أو فتح التطبيق أو المفضلة.</p>
        <GeoCredit/>
      </>}
    </div>
  );
}
