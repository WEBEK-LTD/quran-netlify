#!/usr/bin/env bash
# Builds the listening pack of the recitation check («سمّع لنفسك») from the original models.
# Run once on the API server (and again only when the pack version changes):
#   bash tools/recite-pack/build.sh /home/nuralqur/recite-pack
#   base  — tarteel-ai/whisper-base-ar-quran (Apache-2.0): downloaded by the app, to listen on the phone
#   small — deepdml/whisper-small-ar-quran-mix-norm (Apache-2.0): used by the server's listening service
# Each model is fetched at a fixed revision, exported to ONNX, shrunk to 8-bit and given Arabic
# decoding settings; the phone also gets the runtime files of @huggingface/transformers 3.8.1
# (taken from the listening service's node_modules: run `npm ci` there first).
# Output: <out>/v1/{base,small,ort}/…, manifest.json (all files), phone.json (what the app downloads)
# Needs Python 3.11+ (python3.12 by default, PYTHON=… to change), ~6 GB of free disk while it runs,
# internet access to huggingface.co, pypi.org and download.pytorch.org. Takes 10–20 minutes.
set -euo pipefail
OUT=${1:?usage: build.sh <output folder>}
PY=${PYTHON:-python3.12}
HERE=$(cd "$(dirname "$0")" && pwd)
ORT_SRC=${ORT_SRC:-}
for c in "$ORT_SRC" "$HERE/../recite-service/node_modules/@huggingface/transformers/dist" "$HERE/../../node_modules/@huggingface/transformers/dist"; do
  if [ -n "$c" ] && [ -f "$c/ort-wasm-simd-threaded.jsep.wasm" ]; then ORT_SRC=$c; break; fi
done
[ -f "$ORT_SRC/ort-wasm-simd-threaded.jsep.wasm" ] || { echo "runtime files not found: run npm ci in tools/recite-service first" >&2; exit 1; }

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
"$PY" -m venv "$WORK/venv"
. "$WORK/venv/bin/activate"
pip install -q --upgrade pip
pip install -q torch==2.16.0 --index-url https://download.pytorch.org/whl/cpu || pip install -q torch==2.16.0
pip install -q transformers==4.52.4 tokenizers==0.21.4 optimum==2.1.0 optimum-onnx==0.1.0 \
  onnx==1.24.0 onnxruntime==1.32.0 huggingface_hub==0.36.2 numpy==2.5.5
export HF_HUB_DISABLE_XET=1 HF_HUB_DISABLE_TELEMETRY=1

declare -A SRC=([base]=tarteel-ai/whisper-base-ar-quran [small]=deepdml/whisper-small-ar-quran-mix-norm)
declare -A REV=([base]=fa07a8388b0a3969473357a48146320dd8cfbd36 [small]=2d0929ee4d62cf3642e4184c16e9cb939d86ea78)
for m in base small; do
  echo "== $m: ${SRC[$m]}@${REV[$m]:0:10}"
  python -I -c "import sys; from huggingface_hub import snapshot_download as s; s(sys.argv[1], revision=sys.argv[2], local_dir=sys.argv[3])" \
    "${SRC[$m]}" "${REV[$m]}" "$WORK/src-$m"
  optimum-cli export onnx --model "$WORK/src-$m" --task automatic-speech-recognition-with-past "$WORK/$m"
  mkdir -p "$OUT/v1/$m/onnx"
  python -I "$HERE/quantize.py" "$WORK/$m" "$OUT/v1/$m/onnx"
  python -I "$HERE/generation_config.py" "$WORK/$m"
  for f in config.json generation_config.json preprocessor_config.json tokenizer.json tokenizer_config.json; do
    cp "$WORK/$m/$f" "$OUT/v1/$m/"
  done
done
mkdir -p "$OUT/v1/ort"
cp "$ORT_SRC"/ort-wasm-simd-threaded.jsep.{mjs,wasm} "$OUT/v1/ort/"
cp "$HERE/NOTICE.txt" "$OUT/v1/"
python -I "$HERE/manifest.py" "$OUT/v1"
echo "done: $OUT/v1"
