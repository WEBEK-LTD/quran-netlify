# 8-bit dynamic quantisation of the exported encoder and merged decoder (as transformers.js names them).
import os, sys
from onnxruntime.quantization import quantize_dynamic, QuantType
src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
for name in ['encoder_model', 'decoder_model_merged']:
    enc = name.startswith('encoder')
    quantize_dynamic(f'{src}/{name}.onnx', f'{dst}/{name}_quantized.onnx',
                     weight_type=QuantType.QUInt8 if enc else QuantType.QInt8,
                     op_types_to_quantize=['MatMul', 'Gemm'] if enc else ['MatMul', 'Gemm', 'Gather'],
                     extra_options={'EnableSubgraph': True})
