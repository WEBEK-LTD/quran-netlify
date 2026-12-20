# Tarteel's models ship without the language settings: add Arabic / transcribe / no timestamps.
import json, sys
d = sys.argv[1]
g = json.load(open(f'{d}/generation_config.json'))
if 'lang_to_id' not in g:
    tok = json.load(open(f'{d}/added_tokens.json'))
    g.update({
        'is_multilingual': True,
        'lang_to_id': {'<|ar|>': tok['<|ar|>']},
        'task_to_id': {'transcribe': tok['<|transcribe|>'], 'translate': tok['<|translate|>']},
        'no_timestamps_token_id': tok['<|notimestamps|>'],
        'forced_decoder_ids': [[1, tok['<|ar|>']], [2, tok['<|transcribe|>']], [3, tok['<|notimestamps|>']]],
    })
    json.dump(g, open(f'{d}/generation_config.json', 'w'), indent=2)
