#!/usr/bin/env python3
"""Submit an uploaded iOS build for App Store review (App Store Connect API).

Run by .github/workflows/app-ios-submit.yml. Steps:
  1. find the app (bundle id) and the build (version + build number), wait until it is VALID;
  2. find or create the App Store version (e.g. 1.0.1), attach the build;
  3. fill «What's New» in every localization the app has;
  4. copy the App Review details (contact, demo account) from the live version if missing;
  5. answer export compliance if the build still asks; 6. create + submit the review submission.
Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_FILE, BUNDLE_ID, APP_VERSION, BUILD_NUMBER.
Never prints secrets or the review details.
"""
import json, os, sys, time, urllib.request, urllib.error
import jwt  # PyJWT[crypto]

API = 'https://api.appstoreconnect.apple.com'
KEY_ID, ISSUER = os.environ['ASC_KEY_ID'], os.environ['ASC_ISSUER_ID']
KEY = open(os.environ['ASC_KEY_FILE']).read()
BUNDLE = os.environ.get('BUNDLE_ID', 'net.nuralquran.app')
VERSION, BUILD = os.environ['APP_VERSION'], os.environ['BUILD_NUMBER']
REPLACE = os.environ.get('REPLACE') == '1'   # swap the build of a version that is waiting for review

WHATS_NEW = {
    "ar": "• بطاقة «الصلاة القادمة» بشكل جديد متحرك: الشمس والقمر على قوس اليوم، اسحبها لتتصفّح أوقات الصلوات.\n• صفحة جديدة «حِكم ومعلومات إسلامية»: آيات وأحاديث وعِبر من قصص الأنبياء ومعلومات عن القرآن، مع معناها ومصدرها، وتشاركها صورةً.\n• التقويم الهجري بكل المناسبات، وإمساكية رمضان، وتذكيرات الصيام.\n• تحسينات وإصلاحات.",
    "en": "• A new moving «Next prayer» card: the sun and moon on the arc of the day. Drag them to browse the prayer times.\n• A new page, «Islamic wisdom and facts»: ayahs, hadith, lessons from the stories of the prophets and facts about the Quran, with meanings and sources, to share as an image.\n• The Hijri calendar with every occasion, the Ramadan imsakiya and fasting reminders.\n• Improvements and fixes.",
    "tr": "• Yeni hareketli «Sıradaki namaz» kartı: günün yayında güneş ve ay. Vakitlere göz atmak için sürükleyin.\n• Yeni sayfa «İslami hikmetler ve bilgiler»: anlamı ve kaynağıyla ayetler, hadisler, peygamber kıssalarından ibretler ve Kur'an hakkında bilgiler; resim olarak paylaşın.\n• Tüm özel günlerle Hicri takvim, Ramazan imsakiyesi ve oruç hatırlatmaları.\n• İyileştirmeler ve düzeltmeler.",
    "fr": "• Une nouvelle carte animée « Prochaine prière » : le soleil et la lune sur l'arc du jour. Faites-les glisser pour parcourir les heures de prière.\n• Une nouvelle page « Sagesses et savoirs islamiques » : versets, hadiths, leçons des récits des prophètes et savoirs sur le Coran, avec sens et sources, à partager en image.\n• Le calendrier hégirien, l'imsakiya du Ramadan et les rappels de jeûne.\n• Améliorations et corrections.",
    "ur": "• «اگلی نماز» کا نیا متحرک کارڈ: دن کی قوس پر سورج اور چاند۔ اوقاتِ نماز دیکھنے کے لیے انہیں کھینچیں۔\n• نیا صفحہ «اسلامی حکمتیں اور معلومات»: آیات، احادیث، انبیاء کے قصوں سے عبرتیں اور قرآن کے بارے میں معلومات، معنی اور حوالے کے ساتھ، جنہیں تصویر کی صورت میں شیئر کریں۔\n• تمام مواقع کے ساتھ ہجری کیلنڈر، رمضان امساکیہ اور روزے کی یاددہانیاں۔\n• بہتریاں اور اصلاحات۔",
    "id": "• Kartu «Salat berikutnya» baru yang bergerak: matahari dan bulan di busur hari. Geser untuk menelusuri waktu salat.\n• Halaman baru «Hikmah dan pengetahuan Islam»: ayat, hadis, pelajaran dari kisah para nabi, dan pengetahuan tentang Al-Qur'an, beserta makna dan sumbernya, bisa dibagikan sebagai gambar.\n• Kalender Hijriah dengan semua hari besar, imsakiyah Ramadan, dan pengingat puasa.\n• Peningkatan dan perbaikan.",
}


def token():
    now = int(time.time())
    return jwt.encode({'iss': ISSUER, 'iat': now, 'exp': now + 1100, 'aud': 'appstoreconnect-v1'},
                      KEY, algorithm='ES256', headers={'kid': KEY_ID, 'typ': 'JWT'})


def call(method, path, body=None, ok404=False):
    req = urllib.request.Request(API + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={'Authorization': 'Bearer ' + token(), 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        if ok404 and e.code == 404:
            return None
        detail = e.read().decode(errors='replace')
        try:
            errs = json.loads(detail).get('errors', [])
            detail = '; '.join(f"{x.get('code')}: {x.get('title')} — {x.get('detail')}" for x in errs) or detail
        except Exception:
            pass
        sys.exit(f'::error::{method} {path.split("?")[0]} → HTTP {e.code}: {detail[:1500]}')


def main():
    apps = call('GET', f'/v1/apps?filter[bundleId]={BUNDLE}')['data']
    if not apps:
        sys.exit(f'::error::no app with bundle id {BUNDLE}')
    app = apps[0]['id']
    print(f'app {app}')

    # 1. the build
    build = None
    for i in range(60):
        bs = call('GET', f'/v1/builds?filter[app]={app}&filter[version]={BUILD}'
                         f'&filter[preReleaseVersion.version]={VERSION}&limit=5')['data']
        if bs:
            build = bs[0]
            st = build['attributes'].get('processingState')
            print(f'build {VERSION} ({BUILD}): {st}')
            if st == 'VALID':
                break
            if st in ('FAILED', 'INVALID'):
                sys.exit(f'::error::build {BUILD} is {st} in App Store Connect')
        else:
            print(f'build {VERSION} ({BUILD}) not visible yet')
        time.sleep(30)
    else:
        sys.exit('::error::the build did not finish processing within 30 minutes')
    bid = build['id']
    if build['attributes'].get('usesNonExemptEncryption') is None:
        call('PATCH', f'/v1/builds/{bid}', {'data': {'type': 'builds', 'id': bid,
                                                     'attributes': {'usesNonExemptEncryption': False}}})
        print('export compliance: no non-exempt encryption')

    # 2. the version
    vers = call('GET', f'/v1/apps/{app}/appStoreVersions?filter[platform]=IOS&limit=50')['data']
    live = next((v for v in vers if v['attributes']['appStoreState'] in ('READY_FOR_SALE', 'READY_FOR_DISTRIBUTION')), None)
    ver = next((v for v in vers if v['attributes']['versionString'] == VERSION), None)
    if ver and REPLACE and ver['attributes']['appStoreState'] in ('WAITING_FOR_REVIEW', 'IN_REVIEW'):
        # REPLACE=1: take the waiting version out of review (it becomes DEVELOPER_REJECTED), then
        # submit it again below with the new build
        active = call('GET', f'/v1/reviewSubmissions?filter[app]={app}&filter[platform]=IOS'
                             f'&filter[state]=WAITING_FOR_REVIEW,IN_REVIEW&limit=5')['data']
        for sub in active:
            call('PATCH', f"/v1/reviewSubmissions/{sub['id']}", {'data': {
                'type': 'reviewSubmissions', 'id': sub['id'], 'attributes': {'canceled': True}}})
            print(f"review submission {sub['id']} canceled (to replace the build)")
        for _ in range(40):
            time.sleep(15)
            ver = call('GET', f"/v1/appStoreVersions/{ver['id']}")['data']
            st = ver['attributes']['appStoreState']
            print(f'version {VERSION}: {st}')
            if st in ('DEVELOPER_REJECTED', 'PREPARE_FOR_SUBMISSION'):
                break
        else:
            sys.exit('::error::the version did not leave review within 10 minutes')
    if ver and ver['attributes']['appStoreState'] not in ('PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED',
                                                          'METADATA_REJECTED', 'INVALID_BINARY'):
        print(f"version {VERSION} is already {ver['attributes']['appStoreState']} — nothing to submit")
        return
    if not ver:
        # an older version still waiting for review (e.g. 1.0.5 when 1.0.6 is ready): Apple takes one version in
        # review at a time, and the new one contains it — take it out of review and reuse it under the new number
        older = next((v for v in vers if v['attributes']['appStoreState'] in ('WAITING_FOR_REVIEW', 'IN_REVIEW')), None)
        if older:
            active = call('GET', f'/v1/reviewSubmissions?filter[app]={app}&filter[platform]=IOS'
                                 f'&filter[state]=WAITING_FOR_REVIEW,IN_REVIEW&limit=5')['data']
            for sub in active:
                call('PATCH', f"/v1/reviewSubmissions/{sub['id']}", {'data': {
                    'type': 'reviewSubmissions', 'id': sub['id'], 'attributes': {'canceled': True}}})
                print(f"review of {older['attributes']['versionString']} canceled: {VERSION} replaces it")
            for _ in range(40):
                time.sleep(15)
                older = call('GET', f"/v1/appStoreVersions/{older['id']}")['data']
                st = older['attributes']['appStoreState']
                print(f"version {older['attributes']['versionString']}: {st}")
                if st in ('DEVELOPER_REJECTED', 'PREPARE_FOR_SUBMISSION'):
                    break
            else:
                sys.exit('::error::the older version did not leave review within 10 minutes')
        # an unsubmitted editable version with another number: rename it instead of a second one
        ver = next((v for v in [older] + vers if v and v['attributes']['appStoreState'] in
                    ('PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED')), None)
        if ver:
            call('PATCH', f"/v1/appStoreVersions/{ver['id']}", {'data': {'type': 'appStoreVersions', 'id': ver['id'],
                                                                          'attributes': {'versionString': VERSION}}})
            print(f"renamed draft version to {VERSION}")
        else:
            ver = call('POST', '/v1/appStoreVersions', {'data': {
                'type': 'appStoreVersions',
                'attributes': {'platform': 'IOS', 'versionString': VERSION, 'releaseType': 'AFTER_APPROVAL'},
                'relationships': {'app': {'data': {'type': 'apps', 'id': app}}}}})['data']
            print(f'created version {VERSION}')
    vid = ver['id']
    call('PATCH', f'/v1/appStoreVersions/{vid}/relationships/build', {'data': {'type': 'builds', 'id': bid}})
    print(f'attached build {BUILD}')

    # 3. What's New
    locs = call('GET', f'/v1/appStoreVersions/{vid}/appStoreVersionLocalizations?limit=50')['data']
    for l in locs:
        code = l['attributes']['locale']
        text = WHATS_NEW.get(code.split('-')[0].lower(), WHATS_NEW['en'])
        call('PATCH', f"/v1/appStoreVersionLocalizations/{l['id']}", {'data': {
            'type': 'appStoreVersionLocalizations', 'id': l['id'], 'attributes': {'whatsNew': text}}})
        print(f"what's new: {code}")

    # 4. App Review details
    have = call('GET', f'/v1/appStoreVersions/{vid}/appStoreReviewDetail', ok404=True)
    if (not have or not have.get('data')) and live:
        prev = call('GET', f"/v1/appStoreVersions/{live['id']}/appStoreReviewDetail", ok404=True)
        if prev and prev.get('data'):
            keep = ('contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail',
                    'demoAccountName', 'demoAccountPassword', 'demoAccountRequired', 'notes')
            attrs = {k: v for k, v in prev['data']['attributes'].items() if k in keep and v is not None}
            call('POST', '/v1/appStoreReviewDetails', {'data': {
                'type': 'appStoreReviewDetails', 'attributes': attrs,
                'relationships': {'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': vid}}}}})
            print('app review details copied from the live version')
    else:
        print('app review details present')

    # 5. submit
    subs = call('GET', f'/v1/reviewSubmissions?filter[app]={app}&filter[platform]=IOS'
                       f'&filter[state]=READY_FOR_REVIEW,UNRESOLVED_ISSUES&limit=5')['data']
    sub = subs[0] if subs else call('POST', '/v1/reviewSubmissions', {'data': {
        'type': 'reviewSubmissions', 'attributes': {'platform': 'IOS'},
        'relationships': {'app': {'data': {'type': 'apps', 'id': app}}}}})['data']
    items = call('GET', f"/v1/reviewSubmissions/{sub['id']}/items?limit=20&include=appStoreVersion")
    has = any(((it.get('relationships') or {}).get('appStoreVersion') or {}).get('data', {}) and
              it['relationships']['appStoreVersion']['data'].get('id') == vid for it in items.get('data', []))
    if not has:
        call('POST', '/v1/reviewSubmissionItems', {'data': {
            'type': 'reviewSubmissionItems',
            'relationships': {'reviewSubmission': {'data': {'type': 'reviewSubmissions', 'id': sub['id']}},
                              'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': vid}}}}})
    call('PATCH', f"/v1/reviewSubmissions/{sub['id']}", {'data': {
        'type': 'reviewSubmissions', 'id': sub['id'], 'attributes': {'submitted': True}}})
    print(f'submitted {VERSION} ({BUILD}) for App Review')


if __name__ == '__main__':
    main()
