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
    'ar': '• جديد: قصص الأنبياء مسموعة ومقروءة، ومسابقات إسلامية للأطفال والكبار على شكل ألعاب، والأحاديث النبوية بدرجة كل حديث.\n• الأذان بصوت الشيخ عمر هشام العربي، ويعمل تلقائيًا من أول فتح.\n• ويدجت للشاشة الرئيسية: المواقيت مع العد التنازلي، آية اليوم، الختمة، المسبحة، الأذكار، التقويم الهجري، والإذاعة.\n• صور مشاركة الآيات بتصميم جديد، وتحسينات وإصلاحات.',
    'en-US': "• New: Stories of the Prophets to read and listen to, Islamic quizzes for kids and adults as games, and Hadith collections with each hadith's grade.\n• The adhan in the voice of Sheikh Omar Hisham Al-Arabi, on from the first launch.\n• Home screen widgets: prayer times with a countdown, verse of the day, khatma, tasbih, adhkar, Hijri calendar and radio.\n• New verse share images, improvements and fixes.",
    'tr-TR': "• Yeni: Peygamber kıssaları (sesli ve yazılı), çocuklar ve yetişkinler için oyun şeklinde İslami bilgi yarışmaları ve derecesiyle hadis koleksiyonları.\n• Şeyh Ömer Hişam el-Arabi'nin sesiyle ezan, ilk açılıştan itibaren açık.\n• Ana ekran widget'ları: geri sayımlı namaz vakitleri, günün ayeti, hatim, tesbih, zikirler, Hicri takvim ve radyo.\n• Yeni ayet paylaşım görselleri, iyileştirmeler.",
    'fr-FR': "• Nouveau : les histoires des prophètes à lire et à écouter, des quiz islamiques pour enfants et adultes sous forme de jeux, et les recueils de hadiths avec le degré de chaque hadith.\n• L'adhan par la voix de cheikh Omar Hisham Al-Arabi, actif dès le premier lancement.\n• Widgets : horaires avec compte à rebours, verset du jour, khatma, tasbih, adhkar, calendrier hégirien et radio.\n• Améliorations et corrections.",
    'ur': '• نیا: انبیاء کے قصے پڑھیں اور سنیں، بچوں اور بڑوں کے لیے کھیل کی صورت میں اسلامی سوالات، اور ہر حدیث کے درجے کے ساتھ احادیث۔\n• شیخ عمر ہشام العربی کی آواز میں اذان، پہلی بار کھولتے ہی فعال۔\n• ہوم اسکرین وجیٹس: الٹی گنتی کے ساتھ اوقاتِ نماز، آج کی آیت، ختم، تسبیح، اذکار، ہجری کیلنڈر اور ریڈیو۔\n• آیات شیئر کرنے کی نئی تصاویر، بہتریاں اور اصلاحات۔',
    'id': '• Baru: kisah para nabi untuk dibaca dan didengar, kuis Islami untuk anak dan dewasa dalam bentuk permainan, dan kumpulan hadis dengan derajat setiap hadis.\n• Azan dengan suara Syekh Omar Hisham Al-Arabi, aktif sejak pertama dibuka.\n• Widget layar utama: jadwal salat dengan hitung mundur, ayat hari ini, khatam, tasbih, zikir, kalender Hijriah dan radio.\n• Gambar berbagi ayat baru, peningkatan dan perbaikan.',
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
