"""A temporary voice, to set the rhythm of a video before the real recording.

    python render/voice.py render/videos/porro-montage.json -o videos/porro/voice

Writes one WAV per line of the script. Record your own voice later: one file
per line, with the same names (01.m4a, 02.m4a...), then run montage.py again.

The voice is Kokoro, a free model that runs on the computer. It needs
`pip install kokoro-onnx soundfile` and two files, kokoro-v1.0.onnx and
voices-v1.0.bin, from github.com/thewh1teagle/kokoro-onnx/releases.
"""
import argparse
import json
from pathlib import Path
import re

import numpy as np

# How French says some names, in the phonetic alphabet. The rest is guessed by the program.
NAMES = {"Rodri": "ʁɔdʁˈi", "Fabián": "fabjˈan", "Porro": "pɔʁˈo", "Olmo": "ɔlmˈo", "Doué": "dwˈe", "Tchouaméni": "tʃwamenˈi",
         "Koné": "konˈe", "Maignan": "mɛɲˈɑ̃", "Dembélé": "dɛmbelˈe", "Laporte": "lapˈɔʁt"}
SPOKEN = [(r"\*", ""), (r"\b1-0\b", "un à zéro"), (r"\b58e\b", "cinquante-huitième")]


def phonetics(text, tokenizer):
    for written, spoken in SPOKEN:
        text = re.sub(written, spoken, text)
    out = ""
    for part in re.split(f"({'|'.join(NAMES)})", text):
        if part in NAMES:
            out = f"{out.rstrip()} {NAMES[part]}"
        elif re.search(r"\w", part):
            before, words, after = re.match(r"^([\s.,…!?:]*)(.*?)([\s.,…!?:]*)$", part, re.S).groups()
            out += before + tokenizer.phonemize(words, "fr-fr").strip() + after
        else:
            out += part
    return out


def main(args):
    from kokoro_onnx import Kokoro
    import soundfile
    voice = Kokoro(str(args.model / "kokoro-v1.0.onnx"), str(args.model / "voices-v1.0.bin"))
    args.output.mkdir(parents=True, exist_ok=True)
    for name, text in json.loads(args.montage.read_text(encoding="utf-8"))["lines"].items():
        if args.lines and name not in args.lines:
            continue
        sound, rate = voice.create(phonetics(text, voice.tokenizer), voice="ff_siwis", speed=args.speed, is_phonemes=True)
        heard = np.flatnonzero(np.abs(sound) > .01)
        sound = sound[max(0, heard[0] - 600):heard[-1] + 1800]                   # no silence before or after
        soundfile.write(args.output / f"{name}.wav", sound, rate)
        print(f"{name}: {len(sound) / rate:.2f} s")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("montage", type=Path)
    parser.add_argument("--lines", nargs="+", help="Only these lines")
    parser.add_argument("--model", type=Path, default=Path("models"), help="Folder with the two files of Kokoro")
    parser.add_argument("--speed", type=float, default=1.12)
    parser.add_argument("-o", "--output", type=Path, required=True)
    main(parser.parse_args())
