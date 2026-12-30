"""Silent device replacement used only in the packaged UI test copy."""
import os
from pathlib import Path
import wave
import time

root = Path(os.environ["ARIS_FIXTURE"])


def query_devices(*args):
    return {"default_samplerate": 22050, "name": "Synthetic input"}


def check_input_settings(**options):
    if options["samplerate"] != 22050:
        raise ValueError("Use fixture rate")


class RawInputStream:
    def __init__(self, callback, blocksize, **kwargs):
        self.callback = callback
        self.size = blocksize

    def start(self):
        if (root / "fail-once").exists():
            (root / "fail-once").unlink()
            raise RuntimeError("Simulated unavailable input")
        for name in ("wake", "question", "math", "follow", "timer"):
            fixture = root / (name + ".wav")
            if not fixture.exists():
                continue
            with wave.open(str(fixture), "rb") as audio:
                assert (audio.getnchannels(), audio.getsampwidth(), audio.getframerate()) == (1, 2, 22050)
                while block := audio.readframes(self.size):
                    self.callback(block, len(block) // 2, None, None)
            fixture.unlink()
            for _ in range(10):
                self.callback(bytes(self.size * 2), self.size, None, None)
            break

    def stop(self):
        pass

    def close(self):
        pass


def play(samples, **kwargs):
    assert abs(samples.astype("int32")).max() > 100
    with (root / "speech.txt").open("a") as log:
        print(samples.size, file=log)
    # Preserve the playback interval for animation checks without a device.
    if not (root / "hold").exists():
        time.sleep(len(samples) / kwargs["samplerate"])
    if (root / "hold").exists():
        (root / "playing").touch()
        time.sleep(30)
