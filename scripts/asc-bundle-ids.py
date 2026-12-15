#!/usr/bin/env python3
"""Make sure the App Store Connect identifiers the iOS build signs with exist (App Store Connect API).

Run by .github/workflows/app-ios.yml before the archive / export:
  - net.nuralquran.app.widgets (the widget extension, ios/App/NQWidgets) is registered;
  - both it and net.nuralquran.app have the App Groups capability (the widgets read the app's
    data from group.net.nuralquran.app).
Xcode's cloud signing then creates the App Store profiles for both. Never fails the build:
problems are printed as warnings (the export step reports what is really missing).
Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_FILE.
"""
import json, os, sys, time, urllib.parse, urllib.request, urllib.error
import jwt  # PyJWT[crypto]

API = 'https://api.appstoreconnect.apple.com'
KEY_ID, ISSUER = os.environ['ASC_KEY_ID'], os.environ['ASC_ISSUER_ID']
KEY = open(os.environ['ASC_KEY_FILE']).read()
APP, WIDGETS = 'net.nuralquran.app', 'net.nuralquran.app.widgets'


def token():
    now = int(time.time())
    return jwt.encode({'iss': ISSUER, 'iat': now, 'exp': now + 1100, 'aud': 'appstoreconnect-v1'},
                      KEY, algorithm='ES256', headers={'kid': KEY_ID, 'typ': 'JWT'})


def call(method, path, body=None):
    req = urllib.request.Request(API + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={'Authorization': 'Bearer ' + token(), 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors='replace')
        try:
            errs = json.loads(detail).get('errors', [])
            detail = '; '.join(f"{x.get('code')}: {x.get('detail') or x.get('title')}" for x in errs) or detail
        except Exception:
            pass
        raise RuntimeError(f'{method} {path.split("?")[0]} → HTTP {e.code}: {detail[:800]}')


def bundle(identifier):
    q = urllib.parse.urlencode({'filter[identifier]': identifier, 'limit': 200})
    for b in call('GET', f'/v1/bundleIds?{q}').get('data', []):
        if b['attributes'].get('identifier') == identifier:
            return b
    return None


def ensure_bundle(identifier, name):
    b = bundle(identifier)
    if b:
        print(f'{identifier}: registered')
        return b
    b = call('POST', '/v1/bundleIds', {'data': {'type': 'bundleIds', 'attributes': {
        'identifier': identifier, 'name': name, 'platform': 'IOS'}}})['data']
    print(f'{identifier}: registered now')
    return b


def ensure_app_groups(b):
    ident = b['attributes']['identifier']
    caps = call('GET', f"/v1/bundleIds/{b['id']}/bundleIdCapabilities?limit=200").get('data', [])
    if any(c['attributes'].get('capabilityType') == 'APP_GROUPS' for c in caps):
        print(f'{ident}: App Groups on')
        return
    call('POST', '/v1/bundleIdCapabilities', {'data': {'type': 'bundleIdCapabilities',
        'attributes': {'capabilityType': 'APP_GROUPS'},
        'relationships': {'bundleId': {'data': {'type': 'bundleIds', 'id': b['id']}}}}})
    print(f'{ident}: App Groups turned on')


def main():
    for ident, name in ((APP, None), (WIDGETS, 'Nur Al-Quran Widgets')):
        try:
            b = ensure_bundle(ident, name) if name else bundle(ident)
            if not b:
                print(f'::warning::{ident} is not registered')
                continue
            ensure_app_groups(b)
        except Exception as e:  # never block the build here
            print(f'::warning::{ident}: {e}')


if __name__ == '__main__':
    main()
