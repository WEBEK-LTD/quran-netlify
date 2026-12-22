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
    "ar": "• المصحف: عرض «صفحة كاملة» كما في المطبوع، مع ملء الشاشة والتكبير، ومصاحف جديدة: التركي، والهندي الباكستاني (١٣ سطرًا)، وورش، وقالون.\n• الأذكار: حصن المسلم كاملًا مع فهرس وبحث.\n• المسابقات: أكثر من ٥٠٠ سؤال للكبار وأكثر من ٥٠٠ للأطفال، دون تكرار.\n• زر لإغلاق مشغّل التلاوة على الهاتف.\n• تحسينات وإصلاحات.",
    "en": "• Mushaf: a «Full page» view as in print, with full screen and zoom, and new mushafs: Turkish, Indo-Pak (13 lines), Warsh and Qalun.\n• Adhkar: the whole of Hisn al-Muslim, with an index and search.\n• Quiz: more than 500 questions for adults and more than 500 for children, without repeats.\n• A button to close the recitation player on phones.\n• Improvements and fixes.",
    "tr": "• Mushaf: basılı gibi «Tam sayfa» görünümü, tam ekran ve yakınlaştırma; yeni mushaflar: Türkiye, Hint-Pakistan (13 satır), Verş ve Kālûn.\n• Zikirler: dizin ve arama ile Hisnü'l-Müslim'in tamamı.\n• Bilgi yarışması: yetişkinler için 500'den fazla, çocuklar için 500'den fazla soru, tekrarsız.\n• Telefonda tilavet oynatıcısını kapatma düğmesi.\n• İyileştirmeler ve düzeltmeler.",
    "fr": "• Mushaf : une vue « Page entière » comme à l'imprimé, avec plein écran et zoom, et de nouveaux mushafs : turc, indo-pakistanais (13 lignes), Warsh et Qalun.\n• Adhkar : tout Hisn al-Muslim, avec index et recherche.\n• Quiz : plus de 500 questions pour les adultes et plus de 500 pour les enfants, sans répétition.\n• Un bouton pour fermer le lecteur de récitation sur téléphone.\n• Améliorations et corrections.",
    "ur": "• مصحف: چھپے ہوئے نسخے جیسا «پورا صفحہ» منظر، پوری اسکرین اور زوم کے ساتھ، اور نئے مصاحف: ترکی، انڈو پاک (13 سطری)، ورش اور قالون۔\n• اذکار: پوری حصن المسلم، فہرست اور تلاش کے ساتھ۔\n• کوئز: بڑوں کے لیے 500 سے زیادہ اور بچوں کے لیے 500 سے زیادہ سوالات، بغیر تکرار کے۔\n• فون پر تلاوت پلیئر بند کرنے کا بٹن۔\n• بہتریاں اور اصلاحات۔",
    "id": "• Mushaf: tampilan «Halaman penuh» seperti cetakan, dengan layar penuh dan zoom, serta mushaf baru: Turki, India-Pakistan (13 baris), Warsy, dan Qalun.\n• Dzikir: Hisnul Muslim lengkap dengan indeks dan pencarian.\n• Kuis: lebih dari 500 soal untuk dewasa dan lebih dari 500 untuk anak-anak, tanpa pengulangan.\n• Tombol untuk menutup pemutar tilawah di ponsel.\n• Peningkatan dan perbaikan.",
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
        # an unsubmitted editable version with another number: rename it instead of a second one
        ver = next((v for v in vers if v['attributes']['appStoreState'] == 'PREPARE_FOR_SUBMISSION'), None)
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
