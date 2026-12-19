# manifest.json: every file of the pack with its size and SHA-256 (checked after download).
import hashlib, json, os, sys
root = sys.argv[1]
files = []
for dirpath, _, names in os.walk(root):
    for n in sorted(names):
        if n == 'manifest.json': continue
        p = os.path.join(dirpath, n); rel = os.path.relpath(p, root).replace(os.sep, '/')
        h = hashlib.sha256(open(p, 'rb').read()).hexdigest()
        files.append({'path': rel, 'size': os.path.getsize(p), 'sha256': h})
files.sort(key=lambda f: f['path'])
json.dump({'version': 'v1', 'files': files}, open(os.path.join(root, 'manifest.json'), 'w'), indent=1)
print(len(files), 'files', sum(f['size'] for f in files), 'bytes')
