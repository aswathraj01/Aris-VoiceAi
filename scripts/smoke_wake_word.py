"""Synthetic offline wake/command regression. Never opens a microphone or speaker."""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import wave
from pathlib import Path
from unittest.mock import patch

import numpy as np
from vosk import KaldiRecognizer, Model, SetLogLevel

SetLogLevel(-1)
root = Path(__file__).resolve().parents[1]
model_path = Path(os.environ.get("ARIS_VOSK_MODEL_DIR", str(Path(os.environ.get("LOCALAPPDATA", "")) / "ARIS" / "models" / "vosk-model-small-en-us-0.15")))
if not (model_path / "am").is_dir():
    raise SystemExit("Offline speech model is not installed.")
spec = importlib.util.spec_from_file_location("aris_voice_worker", root / "voice" / "worker.py")
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)
model = Model(str(model_path))
worker.model = model

fixtures = [
    ("Hey Iris", True), ("Iris", True),
    ("Hey ARIS", None), ("Hey Aries", False), ("Hey Iris, open Chrome", True if "en-us" in model_path.name else None),
    ("Harris", False), ("Hey Harris", False), ("Hey there", False), ("Hey there's", False),
    ("here is the answer", False), ("Irish coffee", False), ("open Chrome", False),
    ("I know Iris", False), ("hey Irish coffee", False), ("hey Alice", False),
]

def synthesize(phrase, folder):
    path = Path(folder) / "fixture.wav"
    subprocess.run([sys.executable, "-B", "-c",
                    "import sys,pyttsx3;e=pyttsx3.init();e.save_to_file(sys.argv[1],sys.argv[2]);e.runAndWait();e.stop()",
                    phrase, str(path)], check=True, timeout=30, capture_output=True)
    with wave.open(str(path), "rb") as wav:
        rate, channels = wav.getframerate(), wav.getnchannels()
        pcm = np.frombuffer(wav.readframes(wav.getnframes()), dtype=np.int16)
        if channels > 1:
            pcm = pcm.reshape((-1, channels)).astype(np.float32).mean(axis=1)
    path.unlink()
    return rate, pcm

def blocks_for(pcm, src_rate, rate):
    positions = np.arange(round(len(pcm) * rate / src_rate), dtype=np.float64) * src_rate / rate
    data = np.interp(positions, np.arange(len(pcm)), pcm.astype(np.float32)).clip(-32768, 32767).astype(np.int16).tobytes()
    return [data[i:i+8000] for i in range(0, len(data), 8000)]

def recognize(blocks, rate, grammar=None):
    recognizer = KaldiRecognizer(model, rate, grammar) if grammar else KaldiRecognizer(model, rate)
    results = []
    for block in blocks:
        if recognizer.AcceptWaveform(block):
            results.append(json.loads(recognizer.Result()).get("text", ""))
    results.append(json.loads(recognizer.FinalResult()).get("text", ""))
    return [s for s in results if s]

def check_worker(blocks, rate):
    worker.clear_audio_queue()
    worker.wake_audio_buffer = []
    worker.recognizer = worker.make_recognizer(wake=True)
    worker.mode = "wake"
    worker.armed = True
    # Simulate a real endpoint: silence after a finite spoken utterance.
    silence = b"\x00" * 8000
    with patch.object(worker, "acknowledge_and_listen") as ack, patch.object(worker, "start_conversation") as start, patch.object(worker, "finish_command") as finish:
        for block in blocks + [silence] * round(1.5 * rate / 4000):
            worker.AUDIO_QUEUE.put(block)
            worker.process_audio()
            if ack.called or start.called or finish.called:
                return finish.call_args.args[0] if finish.called else True
    return False

failures = []
with tempfile.TemporaryDirectory(prefix="aris-wake-check-") as folder:
    for phrase, expected in fixtures:
        src_rate, pcm = synthesize(phrase, folder)
        for rate in sorted({src_rate, 48000}):
            worker.active_sample_rate = rate
            blocks = blocks_for(pcm, src_rate, rate)
            grammar = recognize(blocks, rate, worker.WAKE_GRAMMAR)
            full = " ".join(recognize(blocks, rate))
            candidate = any(worker.wake_candidate(s) for s in grammar)
            accepted = candidate and worker.wake_tail(full) is not None
            endpoint_accepted = check_worker(blocks, rate)
            print(json.dumps({"phrase": phrase, "rate": rate, "grammar": grammar, "full": full, "accepted": accepted, "worker_accepted": endpoint_accepted}), flush=True)
            if expected is not None and (accepted != expected or bool(endpoint_accepted) != expected):
                failures.append((phrase, rate))
            if phrase == "Hey Iris, open Chrome" and expected and endpoint_accepted != "open chrome":
                failures.append(("command tail", rate))
            if phrase == "open Chrome":
                if full != "open chrome":
                    failures.append(("separate command", rate))
if failures:
    raise SystemExit("Wake/command fixture failures: " + repr(failures))
print("Synthetic wake and separate command checks passed. Live microphone/speaker not tested.")
