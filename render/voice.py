"""A temporary voice, to set the rhythm of a video before the real recording.

    python render/voice.py render/videos/porro-montage.json --model models/supertonic-3 -o videos/porro/voice

Writes one WAV per line of the script. Record your own voice later: one file
per line, with the same names (01.m4a, 02.m4a...), then run montage.py again.

The voice is Supertonic 3, a free model that runs on the computer (M1 to M5 are
men, F1 to F5 women). It needs `pip install sherpa-onnx soundfile` and the
unpacked sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2, from
github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models.
Its licence allows publishing the sound, but say that the voice is a computer's.
"""
import argparse
import json
from pathlib import Path
import re

import numpy as np

SPEAKERS = [f"F{i}" for i in range(1, 6)] + [f"M{i}" for i in range(1, 6)]
# The model reads spelling, not phonetics: these words are written the way they sound.
SPOKEN = [(r"\*", ""), (r"\b1-0\b", "un à zéro"), (r"\b58e\b", "cinquante-huitième"), (r"\b250\b", "deux cent cinquante"),
          (r"\b26\b", "vingt-six"), (r"\b19\b", "diz-neuf"), (r"\b7\b", "sept"), (r"\b6\b", "six"), (r"\b5\b", "cinq"), (r"\b2\b", "deux"),
          (r"\bkm/h\b", "kilomètres-heure"), (r"\bFabián\b", "Fabiane"), (r"\bMaignan\b", "Ménian")]


def spoken(text):
    for written, said in SPOKEN:
        text = re.sub(written, said, text)
    return text[0].upper() + text[1:]


def load(folder):
    import sherpa_onnx
    part = lambda name: str(folder / name)
    model = sherpa_onnx.OfflineTtsModelConfig()
    model.supertonic = sherpa_onnx.OfflineTtsSupertonicModelConfig(
        duration_predictor=part("duration_predictor.int8.onnx"), text_encoder=part("text_encoder.int8.onnx"), vector_estimator=part("vector_estimator.int8.onnx"),
        vocoder=part("vocoder.int8.onnx"), tts_json=part("tts.json"), unicode_indexer=part("unicode_indexer.bin"), voice_style=part("voice.bin"))
    model.num_threads = 4
    engine = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=model))

    def say(text, speaker, speed):
        how = sherpa_onnx.GenerationConfig()
        how.sid, how.speed, how.num_steps, how.extra = SPEAKERS.index(speaker), speed, 12, {"lang": "fr"}
        audio = engine.generate(text, how)
        return np.array(audio.samples, "f4"), audio.sample_rate
    return say


def main(args):
    import soundfile
    say = load(args.model)
    args.output.mkdir(parents=True, exist_ok=True)
    video = json.loads(args.montage.read_text(encoding="utf-8"))
    for name, text in video["lines"].items():
        if args.lines and name not in args.lines:
            continue
        sound, rate = say(spoken(text), args.speaker, args.speed * video.get("speeds", {}).get(name, 1))
        heard = np.flatnonzero(np.abs(sound) > .01)
        sound = sound[max(0, heard[0] - rate // 40):heard[-1] + rate // 13]       # no silence before or after
        soundfile.write(args.output / f"{name}.wav", sound, rate)
        print(f"{name}: {len(sound) / rate:.2f} s")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("montage", type=Path)
    parser.add_argument("--lines", nargs="+", help="Only these lines")
    parser.add_argument("--model", type=Path, default=Path("models/supertonic-3"), help="Folder with the files of Supertonic")
    parser.add_argument("--speaker", choices=SPEAKERS, default="M3")
    parser.add_argument("--speed", type=float, default=1., help="1.1 is ten percent faster. \"speeds\" in the montage does it for one line")
    parser.add_argument("-o", "--output", type=Path, required=True)
    main(parser.parse_args())
