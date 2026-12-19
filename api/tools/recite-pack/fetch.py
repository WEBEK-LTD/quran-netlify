"""Download one model at a fixed revision: only the files the export needs, retrying when
huggingface.co asks to slow down (429) or the connection drops.
usage: python fetch.py <repo> <revision> <folder>"""
import sys
import time

from huggingface_hub import snapshot_download

repo, rev, out = sys.argv[1:4]
WANT = ['*.json', '*.txt', '*.safetensors', 'pytorch_model.bin']
for attempt in range(8):
    try:
        snapshot_download(repo, revision=rev, local_dir=out, allow_patterns=WANT, max_workers=2)
        break
    except Exception as e:  # noqa: BLE001 - any network failure: wait and try again
        if attempt == 7:
            raise
        wait = min(300, 20 * 2 ** attempt)
        print(f'  {type(e).__name__}: {str(e)[:120]} — retrying in {wait}s', flush=True)
        time.sleep(wait)
