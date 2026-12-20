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
    'ar': "• جديد: «سمّع لنفسك»: اقرأ من حفظك بصوتك، ونتابعك كلمة كلمة، ونعلّم على ما نسيته أو قرأته بخلاف المصحف. ويعمل بدون إنترنت بعد تنزيل ملفاته.\n• خطوط جديدة للمصحف وللتطبيق من الإعدادات لمن يجد صعوبة في القراءة، وخيار الكتابة المبسّطة للمصحف.\n• إعلانات فريق نور القرآن تصلك إشعاراً وتظهر في الصفحة الرئيسية.\n• تحسينات وإصلاحات.",
    'en-US': "• New: Recite to yourself. Recite from memory and we follow you word by word, marking what you forgot or read differently from the Mushaf. Works offline once its files are downloaded.\n• New fonts for the Quran text and the app in Settings, for easier reading, and a simple spelling option for the Mushaf.\n• Announcements from the Nur Al-Quran team arrive as notifications and on the home screen.\n• Improvements and fixes.",
    'tr-TR': "• Yeni: Kendine ezber dinlet. Ezberden oku, seni kelime kelime takip edelim; unuttuğun veya Mushaf'tan farklı okuduğun yerleri işaretleyelim. Dosyaları indirildikten sonra internetsiz çalışır.\n• Ayarlar'da Kuran metni ve uygulama için yeni yazı tipleri ile Mushaf için sade yazım seçeneği.\n• Nur Al-Quran ekibinin duyuruları bildirim olarak ve ana ekranda.\n• İyileştirmeler ve düzeltmeler.",
    'fr-FR': "• Nouveau : Récitez de mémoire. Récitez et nous vous suivons mot à mot, en signalant ce que vous avez oublié ou lu autrement que le Mushaf. Fonctionne hors ligne une fois ses fichiers téléchargés.\n• Nouvelles polices pour le texte du Coran et l'application dans les Réglages, et une orthographe simple pour le Mushaf.\n• Les annonces de l'équipe Nur Al-Quran arrivent en notification et sur l'accueil.\n• Améliorations et corrections.",
    'ur': "• نیا: خود کو سنائیں۔ حفظ سے پڑھیں، ہم لفظ بہ لفظ ساتھ چلیں گے اور جو بھولے یا مصحف سے مختلف پڑھا اس پر نشان لگائیں گے۔ فائلیں ڈاؤن لوڈ کرنے کے بعد انٹرنیٹ کے بغیر بھی چلتا ہے۔\n• ترتیبات میں قرآن کے متن اور ایپ کے لیے نئے خطوط، اور مصحف کے لیے سادہ املا کا اختیار۔\n• نور القرآن ٹیم کے اعلانات اطلاع کی صورت میں اور ہوم اسکرین پر۔\n• بہتریاں اور اصلاحات۔",
    'id': "• Baru: Setor hafalan sendiri. Baca dari hafalan, kami ikuti kata demi kata dan menandai yang terlupa atau dibaca berbeda dari mushaf. Bisa tanpa internet setelah filenya diunduh.\n• Huruf baru untuk teks Al-Quran dan aplikasi di Pengaturan, serta pilihan ejaan sederhana untuk mushaf.\n• Pengumuman tim Nur Al-Quran datang sebagai notifikasi dan di beranda.\n• Peningkatan dan perbaikan.",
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
