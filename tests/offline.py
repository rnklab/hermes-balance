"""Run audio tests on artificial tones and silence. No model, microphone or account."""
import io
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

import av
import numpy as np

ROOT = Path(__file__).resolve().parents[1]


def recording(freq, seconds):
    samples = np.arange(round(16000 * seconds))
    x = 9200 * np.sin(samples * (2 * np.pi * freq / 16000))
    pcm = np.pad(x.astype("<i2"), (1600, 19200))
    ogg = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-f", "s16le", "-ac", "1", "-ar", "16000",
         "-i", "pipe:0", "-c:a", "libopus", "-b:a", "24k", "-f", "ogg", "pipe:1"],
        input=pcm.tobytes(), stdout=subprocess.PIPE, check=True, timeout=10,
    ).stdout
    with av.open(io.BytesIO(ogg), format="ogg") as media:
        return b"".join(struct.pack(">II", p.size, 0) + bytes(p)
                        for p in media.demux(audio=0) if p.size)


def main():
    env = os.environ.copy()
    env["PYTHONPATH"] = os.pathsep.join(filter(None, [str(ROOT / "server"), env.get("PYTHONPATH")]))
    with tempfile.TemporaryDirectory() as folder:
        for i, freq in enumerate((340, 520, 670), 1):
            (Path(folder) / f"fala{i}.opus").write_bytes(recording(freq, 1.2 + i * 0.4))
        for name in ("config_test", "stream_test", "wrist", "decoder", "loopback"):
            inputs = [folder] if name in ("wrist", "decoder") else []
            subprocess.run([sys.executable, "-B", "-P", str(ROOT / "tests" / (name + ".py")), *inputs],
                           cwd=ROOT, env=env, check=True, timeout=120)


if __name__ == "__main__":
    main()
