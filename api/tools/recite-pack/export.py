# Exports a Whisper checkpoint to ONNX (encoder + merged decoder with past), the same as
# `optimum-cli export onnx --model <src> --task automatic-speech-recognition-with-past <out>`
# with every other option at the CLI's default.
# Called directly rather than through optimum-cli: on RHEL-family systems (AlmaLinux, CloudLinux…)
# a venv puts both lib/ and lib64/ site-packages on sys.path, the CLI then finds its command
# files twice and stops with «conflicting subparser: onnxruntime».
import sys
from optimum.exporters.onnx import main_export
from optimum.utils.input_generators import DEFAULT_DUMMY_SHAPES

if __name__ == '__main__':   # the export's check runs in a child process that imports this file
    src, out = sys.argv[1], sys.argv[2]
    main_export(
        model_name_or_path=src,
        output=out,
        task='automatic-speech-recognition-with-past',
        use_subprocess=True,
        **DEFAULT_DUMMY_SHAPES,
    )
