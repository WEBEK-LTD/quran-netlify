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
    "ar": "• المصحف: عرض «صفحة كاملة» كما في المطبوع، مع ملء الشاشة والتكبير، ومصاحف جديدة: التركي، والهندي الباكستاني (١٣ سطرًا)، وورش، وقالون.\n• الأذكار: حصن المسلم كاملًا مع فهرس وبحث.\n• المسابقات: أكثر من ٥٠٠ سؤال للكبار وأكثر من ٥٠٠ للأطفال، دون تكرار.\n• زر لإغلاق مشغّل التلاوة على الهاتف.\n• تحسينات وإصلاحات.",
    "en-US": "• Mushaf: a «Full page» view as in print, with full screen and zoom, and new mushafs: Turkish, Indo-Pak (13 lines), Warsh and Qalun.\n• Adhkar: the whole of Hisn al-Muslim, with an index and search.\n• Quiz: more than 500 questions for adults and more than 500 for children, without repeats.\n• A button to close the recitation player on phones.\n• Improvements and fixes.",
    "tr-TR": "• Mushaf: basılı gibi «Tam sayfa» görünümü, tam ekran ve yakınlaştırma; yeni mushaflar: Türkiye, Hint-Pakistan (13 satır), Verş ve Kālûn.\n• Zikirler: dizin ve arama ile Hisnü'l-Müslim'in tamamı.\n• Bilgi yarışması: yetişkinler için 500'den fazla, çocuklar için 500'den fazla soru, tekrarsız.\n• Telefonda tilavet oynatıcısını kapatma düğmesi.\n• İyileştirmeler ve düzeltmeler.",
    "fr-FR": "• Mushaf : une vue « Page entière » comme à l'imprimé, avec plein écran et zoom, et de nouveaux mushafs : turc, indo-pakistanais (13 lignes), Warsh et Qalun.\n• Adhkar : tout Hisn al-Muslim, avec index et recherche.\n• Quiz : plus de 500 questions pour les adultes et plus de 500 pour les enfants, sans répétition.\n• Un bouton pour fermer le lecteur de récitation sur téléphone.\n• Améliorations et corrections.",
    "ur": "• مصحف: چھپے ہوئے نسخے جیسا «پورا صفحہ» منظر، پوری اسکرین اور زوم کے ساتھ، اور نئے مصاحف: ترکی، انڈو پاک (13 سطری)، ورش اور قالون۔\n• اذکار: پوری حصن المسلم، فہرست اور تلاش کے ساتھ۔\n• کوئز: بڑوں کے لیے 500 سے زیادہ اور بچوں کے لیے 500 سے زیادہ سوالات، بغیر تکرار کے۔\n• فون پر تلاوت پلیئر بند کرنے کا بٹن۔\n• بہتریاں اور اصلاحات۔",
    "id": "• Mushaf: tampilan «Halaman penuh» seperti cetakan, dengan layar penuh dan zoom, serta mushaf baru: Turki, India-Pakistan (13 baris), Warsy, dan Qalun.\n• Dzikir: Hisnul Muslim lengkap dengan indeks dan pencarian.\n• Kuis: lebih dari 500 soal untuk dewasa dan lebih dari 500 untuk anak-anak, tanpa pengulangan.\n• Tombol untuk menutup pemutar tilawah di ponsel.\n• Peningkatan dan perbaikan.",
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
