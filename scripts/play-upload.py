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
    'ar': "• ويدجت للشاشة الرئيسية: مواقيت الصلاة مع العد التنازلي، آية اليوم، الختمة، المسبحة، الأذكار، التقويم الهجري، تذكير بالسنن، وصلواتي اليوم.\n"
          "• اختر مدينة ويدجت المواقيت وذكر ويدجت المسبحة، وشغّل الإذاعة من الويدجت مباشرة.\n"
          "• الأذان يعمل تلقائيًا، وتذكير بالورد اليومي، وإعدادات جديدة للصلاة.\n"
          "• صور مشاركة الآيات بتصميم جديد وخط المصحف.",
    'en-US': "• Home screen widgets: prayer times with a countdown, verse of the day, khatma, tasbih, adhkar, Hijri calendar, sunnah reminders and today's prayers.\n"
             "• Choose a city for the prayer widget and a dhikr for the tasbih widget; play the radio right from its widget.\n"
             "• The adhan is on from the start, a daily ward reminder and new prayer settings.\n"
             "• Verse share images with a new design and the Mushaf font.",
    'tr-TR': "• Ana ekran widget'ları: geri sayımlı namaz vakitleri, günün ayeti, hatim, tesbih, zikirler, Hicri takvim, sünnet hatırlatmaları ve bugünkü namazlarım.\n"
             "• Namaz widget'ı için şehir, tesbih widget'ı için zikir seçin; radyoyu widget'tan çalın.\n"
             "• Ezan baştan açık, günlük vird hatırlatıcısı ve yeni namaz ayarları.\n"
             "• Yeni tasarımlı ayet paylaşım görselleri.",
    'fr-FR': "• Widgets d'écran d'accueil : horaires de prière avec compte à rebours, verset du jour, khatma, tasbih, adhkar, calendrier hégirien, rappels de sunna et mes prières du jour.\n"
             "• Choisissez la ville du widget des prières et le dhikr du tasbih ; lancez la radio depuis son widget.\n"
             "• L'adhan activé dès le départ, un rappel du wird quotidien et de nouveaux réglages.\n"
             "• Nouvelles images de partage des versets.",
    'ur': "• ہوم اسکرین وجیٹس: الٹی گنتی کے ساتھ نماز کے اوقات، آج کی آیت، ختم، تسبیح، اذکار، ہجری کیلنڈر، سنتوں کی یاد دہانی اور آج کی نمازیں۔\n"
          "• نماز وجیٹ کے لیے شہر اور تسبیح وجیٹ کے لیے ذکر منتخب کریں؛ ریڈیو وجیٹ سے چلائیں۔\n"
          "• اذان شروع سے فعال، روزانہ ورد کی یاد دہانی اور نئی نماز کی ترتیبات۔\n"
          "• آیات شیئر کرنے کی نئی تصاویر۔",
    'id': "• Widget layar utama: jadwal salat dengan hitung mundur, ayat hari ini, khatam, tasbih, zikir, kalender Hijriah, pengingat sunah dan salat saya hari ini.\n"
          "• Pilih kota untuk widget salat dan zikir untuk widget tasbih; putar radio langsung dari widget.\n"
          "• Azan aktif sejak awal, pengingat wirid harian dan pengaturan salat baru.\n"
          "• Gambar berbagi ayat dengan desain baru.",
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
        status = 'completed' if track == 'internal' else 'draft'
        call('PUT', f'{API}/edits/{edit}/tracks/{track}', {'track': track, 'releases': [{
            'versionCodes': [code], 'status': status,
            'releaseNotes': [{'language': k, 'text': v[:500]} for k, v in NOTES.items()],
        }]})
        call('POST', f'{API}/edits/{edit}:commit')
        edit = None
        print(f'versionCode {code} → {track} ({status}).' + ('' if status == 'completed' else ' Publish it in the Play Console.'))
    finally:
        if edit:
            try:
                call('DELETE', f'{API}/edits/{edit}')
            except SystemExit:
                pass


if __name__ == '__main__':
    main()
