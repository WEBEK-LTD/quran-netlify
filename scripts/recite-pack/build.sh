#!/usr/bin/env bash
# Builds the listening pack of the recitation check («سمّع لنفسك») from the original models:
#   base  — tarteel-ai/whisper-base-ar-quran (Apache-2.0): on the phone, without internet
#   small — deepdml/whisper-small-ar-quran-mix-norm (Apache-2.0): on our server
# Each is exported to ONNX (optimum), shrunk to 8-bit (onnxruntime dynamic quantisation), and
# given Arabic decoding settings. The phone also needs the runtime files of
# @huggingface/transformers (the exact version in package.json).
# Output: <out>/v1/{base,small}/…, <out>/v1/ort/…, <out>/v1/manifest.json
# Needs Python 3.10+ and ~6 GB of disk. Run from the repository root:
#   bash scripts/recite-pack/build.sh /path/to/out
set -euo pipefail
OUT=${1:?output folder}
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../.." && pwd)
WORK=$(mktemp -d)
python3 -m venv "$WORK/venv"
. "$WORK/venv/bin/activate"
pip install -q torch 'transformers<4.53' 'optimum[onnxruntime]' onnx onnxruntime
export HF_HUB_DISABLE_XET=1
declare -A SRC=([base]=tarteel-ai/whisper-base-ar-quran [small]=deepdml/whisper-small-ar-quran-mix-norm)
for m in base small; do
  optimum-cli export onnx --model "${SRC[$m]}" --task automatic-speech-recognition-with-past "$WORK/$m"
  mkdir -p "$OUT/v1/$m/onnx"
  python3 -I "$HERE/quantize.py" "$WORK/$m" "$OUT/v1/$m/onnx"
  python3 -I "$HERE/generation_config.py" "$WORK/$m"
  for f in config.json generation_config.json preprocessor_config.json tokenizer.json tokenizer_config.json; do
    cp "$WORK/$m/$f" "$OUT/v1/$m/"
  done
done
mkdir -p "$OUT/v1/ort"
cp "$ROOT"/node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.{mjs,wasm} "$OUT/v1/ort/"
cp "$HERE/NOTICE.txt" "$OUT/v1/"
python3 -I "$HERE/manifest.py" "$OUT/v1"
rm -rf "$WORK"
