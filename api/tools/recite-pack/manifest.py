# manifest.json: every file of the pack with its size and SHA-256.
# phone.json: the files the app downloads (base/, ort/, NOTICE.txt) — the app checks each size.
import hashlib, json, os, sys
root = sys.argv[1]
files = []
for dirpath, _, names in os.walk(root):
    for n in sorted(names):
        if n in ('manifest.json', 'phone.json') or n.startswith('.'): continue
        p = os.path.join(dirpath, n); rel = os.path.relpath(p, root).replace(os.sep, '/')
        h = hashlib.sha256()
        with open(p, 'rb') as f:
            for chunk in iter(lambda: f.read(1 << 20), b''): h.update(chunk)
        files.append({'path': rel, 'size': os.path.getsize(p), 'sha256': h.hexdigest()})
files.sort(key=lambda f: f['path'])
json.dump({'version': 'v1', 'files': files}, open(os.path.join(root, 'manifest.json'), 'w'), indent=1)
phone = [f for f in files if f['path'].startswith(('base/', 'ort/')) or f['path'] == 'NOTICE.txt']
json.dump({'version': 'v1', 'files': phone}, open(os.path.join(root, 'phone.json'), 'w'), indent=1)
print(len(files), 'files', sum(f['size'] for f in files), 'bytes; phone', sum(f['size'] for f in phone), 'bytes')
