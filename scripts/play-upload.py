#!/usr/bin/env python3
"""Google Play: check the access, or upload the signed AAB to a track (.github/workflows/app-android.yml).

  PLAY_SERVICE_ACCOUNT_JSON   the service account's JSON key (GitHub secret, never in the repo)
  PLAY_MODE                   check  → open an edit, list the tracks, delete the edit (changes nothing)
                              upload → upload AAB_PATH and put it on PLAY_TRACK
  PLAY_TRACK                  internal (default) | alpha | beta | production
  AAB_PATH                    the .aab to upload

On the internal track the release is live for the testers at once ("completed"). On the other
tracks it is left as a DRAFT: the owner reviews and publishes it in the Play Console.
"""
import json, os, sys, time, urllib.request, urllib.error, urllib.parse

import jwt  # PyJWT[crypto]

PACKAGE = os.environ.get('PLAY_PACKAGE', 'net.nuralquran.app')
API = f'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{PACKAGE}'
UPLOAD = f'https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/{PACKAGE}'

# Play's "What's new" (500 characters at most per language)
NOTES = {
    "ar": "• التقويم الهجري والميلادي للسنة كاملة بكل المناسبات الإسلامية، مع محوّل للتاريخ.\n• تهنئة يوم العيد والمناسبة، تشاركها صورةً باسمك.\n• إمساكية رمضان لمدينتك.\n• تذكيرات تختارها: صيام الإثنين والخميس والأيام البيض وعرفة وعاشوراء، والسحور والإفطار في رمضان، وسورة الكهف يوم الجمعة، وليالي الوتر.\n• ودجت التقويم الهجري يعرض المناسبة القادمة.\n• تحسينات وإصلاحات.",
    "en-US": "• A full-year Hijri and Gregorian calendar with every Islamic occasion, and a date converter.\n• Greetings on Eid and other occasions, to share as an image with your name.\n• The Ramadan imsakiya for your city.\n• Reminders you choose: Monday and Thursday, the White Days, Arafah and Ashura fasts, suhoor and iftar in Ramadan, Surat Al-Kahf on Friday, and the odd nights.\n• The Hijri calendar widget shows the next occasion.\n• Improvements and fixes.",
    "tr-TR": "• Tüm İslami özel günleriyle bir yıllık Hicri ve miladi takvim, tarih çevirici.\n• Bayram ve özel günlerde, adınızla resim olarak paylaşabileceğiniz tebrikler.\n• Şehriniz için Ramazan imsakiyesi.\n• Seçtiğiniz hatırlatmalar: pazartesi-perşembe, Eyyâm-ı Bîz, Arefe ve Âşûrâ oruçları, Ramazan'da sahur ve iftar, cuma günü Kehf Suresi ve tek geceler.\n• Hicri takvim widget'ı sıradaki özel günü gösterir.\n• İyileştirmeler ve düzeltmeler.",
    "fr-FR": "• Un calendrier hégirien et grégorien de toute l'année avec toutes les fêtes islamiques, et un convertisseur de date.\n• Des vœux pour l'Aïd et les autres occasions, à partager en image avec votre nom.\n• L'imsakiya du Ramadan pour votre ville.\n• Des rappels au choix : jeûnes du lundi et du jeudi, Jours blancs, ‘Arafa et Achoura, shour et iftar, sourate Al-Kahf le vendredi, nuits impaires.\n• Le widget du calendrier hégirien affiche la prochaine occasion.\n• Améliorations et corrections.",
    "ur": "• پورے سال کا ہجری اور عیسوی کیلنڈر تمام اسلامی مواقع کے ساتھ، اور تاریخ بدلنے کا آلہ۔\n• عید اور دیگر مواقع کی مبارکباد، جو آپ اپنے نام کے ساتھ تصویر کی صورت میں بھیج سکتے ہیں۔\n• آپ کے شہر کی رمضان امساکیہ۔\n• اپنی پسند کی یاددہانیاں: پیر اور جمعرات، ایامِ بیض، عرفہ اور عاشورا کے روزے، رمضان میں سحری اور افطار، جمعہ کو سورۃ الکہف، اور طاق راتیں۔\n• ہجری کیلنڈر ویجیٹ اگلا موقع دکھاتا ہے۔\n• بہتریاں اور اصلاحات۔",
    "id": "• Kalender Hijriah dan Masehi setahun penuh dengan semua hari besar Islam, serta konversi tanggal.\n• Ucapan Idul Fitri dan hari besar lainnya, bisa dibagikan sebagai gambar dengan nama Anda.\n• Imsakiyah Ramadan untuk kota Anda.\n• Pengingat pilihan: puasa Senin-Kamis, Ayyamul Bidh, Arafah dan Asyura, sahur dan berbuka, Surah Al-Kahfi hari Jumat, dan malam ganjil.\n• Widget kalender Hijriah menampilkan hari besar berikutnya.\n• Peningkatan dan perbaikan.",
}


def fail(msg):
    print(f'::error::{msg}')
    sys.exit(1)


def access_token():
    raw = os.environ.get('PLAY_SERVICE_ACCOUNT_JSON', '').strip()
    if not raw:
        fail('PLAY_SERVICE_ACCOUNT_JSON is not set')
    try:
        sa = json.loads(raw)
        email, key = sa['client_email'], sa['private_key']
    except Exception:
        fail('PLAY_SERVICE_ACCOUNT_JSON is not the service account JSON key (open the downloaded .json in Notepad and paste all of it)')
    print(f'service account: {email}')
    now = int(time.time())
    assertion = jwt.encode({
        'iss': email, 'scope': 'https://www.googleapis.com/auth/androidpublisher',
        'aud': 'https://oauth2.googleapis.com/token', 'iat': now, 'exp': now + 3600,
    }, key, algorithm='RS256')
    body = urllib.parse.urlencode({'grant_type': 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion': assertion}).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request('https://oauth2.googleapis.com/token', body), timeout=30) as r:
            return json.load(r)['access_token']
    except urllib.error.HTTPError as e:
        fail(f'Google sign-in failed ({e.code}): {e.read().decode()[:300]}')


TOKEN = None


def call(method, url, body=None, data=None, ctype='application/json'):
    headers = {'Authorization': f'Bearer {TOKEN}'}
    if body is not None:
        data = json.dumps(body).encode()
    if data is not None:
        headers['Content-Type'] = ctype
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=600) as r:
            txt = r.read().decode()
            return json.loads(txt) if txt else {}
    except urllib.error.HTTPError as e:
        msg = e.read().decode()[:600]
        if e.code in (401, 403):
            fail(f'Play refused ({e.code}). In Play Console → Users and permissions, invite the service account '
                 f'and give it the release permissions on the app. Details: {msg}')
        fail(f'{method} {url.split(PACKAGE)[-1]} → {e.code}: {msg}')


def main():
    global TOKEN
    mode = os.environ.get('PLAY_MODE', 'check')
    track = os.environ.get('PLAY_TRACK', 'internal') or 'internal'
    if track not in ('internal', 'alpha', 'beta', 'production'):
        fail(f'unknown track {track}')
    TOKEN = access_token()
    edit = call('POST', f'{API}/edits', {})['id']
    try:
        tracks = call('GET', f'{API}/edits/{edit}/tracks').get('tracks', [])
        for t in tracks:
            rel = [f"{r.get('status')} {','.join(r.get('versionCodes', []))}" for r in t.get('releases', [])]
            print(f"track {t['track']}: {'; '.join(rel) or '—'}")
        if mode == 'check':
            print('Access to Google Play works. Nothing was changed.')
            return
        aab = os.environ.get('AAB_PATH', '')
        if not aab or not os.path.isfile(aab):
            fail(f'no AAB at {aab!r}')
        print(f'uploading {aab} ({os.path.getsize(aab) // 1024} KB)…')
        with open(aab, 'rb') as f:
            bundle = call('POST', f'{UPLOAD}/edits/{edit}/bundles?uploadType=media', data=f.read(), ctype='application/octet-stream')
        code = str(bundle['versionCode'])
        print(f'uploaded versionCode {code}')
        # internal → testers at once; PLAY_STATUS=completed on production → sent to Google's review and
        # published when approved (unless managed publishing is on); otherwise a draft for the Play Console
        status = os.environ.get('PLAY_STATUS') or ('completed' if track == 'internal' else 'draft')
        if status not in ('completed', 'draft'):
            fail(f'unknown status {status}')
        call('PUT', f'{API}/edits/{edit}/tracks/{track}', {'track': track, 'releases': [{
            'versionCodes': [code], 'status': status,
            'releaseNotes': [{'language': k, 'text': v[:500]} for k, v in NOTES.items()],
        }]})
        call('POST', f'{API}/edits/{edit}:commit')
        edit = None
        print(f'versionCode {code} → {track} ({status}).' + ('' if status == 'completed' else ' Publish it in the Play Console.') + (' Sent to Google for review.' if track == 'production' and status == 'completed' else ''))
    finally:
        if edit:
            try:
                call('DELETE', f'{API}/edits/{edit}')
            except SystemExit:
                pass


if __name__ == '__main__':
    main()
