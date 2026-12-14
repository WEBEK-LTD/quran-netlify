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

WHATS_NEW = {
    'ar': "• تصفّح الغرف الأخرى وأنت داخل غرفة صوتية دون أن تغادرها.\n"
          "• لا تعمل التلاوة أو الإذاعة أثناء الغرفة الصوتية، حتى عند فتح الميكروفون.\n"
          "• المصحف والتفسير يعملان دون إنترنت، ويمكنك تنزيل التلاوات للاستماع دون اتصال.\n"
          "• التاريخ الهجري بتقويم أم القرى، مع إمكانية ضبطه من الإعدادات.\n"
          "• تحسينات وإصلاحات.",
    'en': "• Browse other rooms while you stay in a voice room.\n"
          "• Recitation and radio no longer play during a voice room, even when you open the microphone.\n"
          "• The Mushaf and tafsir work without internet, and you can download recitations to listen offline.\n"
          "• Hijri date from the Umm al-Qura calendar, adjustable in Settings.\n"
          "• Improvements and fixes.",
    'tr': "• Sesli bir odadayken diğer odalara göz atın.\n"
          "• Sesli oda sırasında, mikrofon açıldığında bile tilavet ve radyo çalmaz.\n"
          "• Mushaf ve tefsir internetsiz çalışır; tilavetleri çevrimdışı dinlemek için indirebilirsiniz.\n"
          "• Ümmü'l-Kurâ takvimiyle Hicri tarih, Ayarlar'dan düzeltilebilir.\n"
          "• İyileştirmeler ve düzeltmeler.",
    'fr': "• Parcourez les autres salons sans quitter votre salon vocal.\n"
          "• La récitation et la radio ne jouent plus pendant un salon vocal, même micro ouvert.\n"
          "• Le Mushaf et le tafsir fonctionnent sans internet ; téléchargez les récitations pour les écouter hors ligne.\n"
          "• Date hégirienne selon le calendrier Umm al-Qura, réglable dans les Réglages.\n"
          "• Améliorations et corrections.",
    'ur': "• آڈیو روم میں رہتے ہوئے دوسرے رومز دیکھیں۔\n"
          "• آڈیو روم کے دوران تلاوت اور ریڈیو نہیں چلتے، مائیک کھولنے پر بھی نہیں۔\n"
          "• مصحف اور تفسیر انٹرنیٹ کے بغیر چلتے ہیں، اور تلاوتیں آف لائن سننے کے لیے ڈاؤن لوڈ کی جا سکتی ہیں۔\n"
          "• ام القریٰ کیلنڈر کے مطابق ہجری تاریخ، سیٹنگز سے درست کی جا سکتی ہے۔\n"
          "• بہتریاں اور اصلاحات۔",
    'id': "• Jelajahi ruang lain sambil tetap berada di ruang suara.\n"
          "• Tilawah dan radio tidak lagi diputar selama ruang suara, bahkan saat mikrofon dibuka.\n"
          "• Mushaf dan tafsir berfungsi tanpa internet, dan tilawah bisa diunduh untuk didengar offline.\n"
          "• Tanggal Hijriah kalender Umm al-Qura, bisa disesuaikan di Pengaturan.\n"
          "• Peningkatan dan perbaikan.",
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
