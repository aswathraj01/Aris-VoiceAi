"""Hardware-free worker regressions. Mock only device/model boundaries."""
import importlib.util
import sys
import types
import unittest
from unittest.mock import Mock, patch
from pathlib import Path

for name in ("numpy", "sounddevice", "vosk"):
    sys.modules[name] = types.ModuleType(name)
sys.modules["vosk"].KaldiRecognizer = Mock()
sys.modules["vosk"].Model = Mock()
sys.modules["vosk"].SetLogLevel = Mock()
spec = importlib.util.spec_from_file_location("worker", Path(__file__).resolve().parents[1] / "voice" / "worker.py")
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)


class VoiceTests(unittest.TestCase):
    def setUp(self):
        worker.clear_audio_queue()
        worker.armed = True
        worker.mode = "idle"
        worker.active_sample_rate = 16000

    def test_wake_grammar_does_not_accept_ordinary_phrase(self):
        self.assertIsNone(worker.wake_tail("here is the answer"))
        self.assertIsNone(worker.wake_tail("[unk] iris"))
        self.assertIsNone(worker.wake_tail("talk to iris"))
        self.assertEqual(worker.wake_tail("hey aris open chrome"), "open chrome")
        self.assertEqual(worker.wake_tail("iris"), "")

    def test_actual_device_rate_precedes_recognition(self):
        def open_stream():
            worker.active_sample_rate = 48000
        with patch.object(worker, "open_input_stream", side_effect=open_stream), patch.object(worker, "close_input_stream"), patch.object(worker, "make_recognizer", side_effect=lambda **kw: worker.active_sample_rate), patch.object(worker, "send"):
            worker.begin_wake_monitoring()
            self.assertEqual(worker.recognizer, 48000)
            worker.active_sample_rate = 16000
            worker.begin_command_capture(conversation=True)
            self.assertEqual(worker.recognizer, 48000)

    def test_silence_timeout_even_with_queued_audio(self):
        worker.mode = "conversation"
        worker.last_voice_activity_at = 1
        worker.AUDIO_QUEUE.put(b"\x00\x00")
        with patch.object(worker.time, "monotonic", return_value=100), patch.object(worker, "end_conversation") as end:
            worker.process_audio()
            end.assert_called_once()

    def test_command_timeout_even_with_queued_audio(self):
        worker.mode = "command"
        worker.command_started_at = 1
        worker.AUDIO_QUEUE.put(b"\x00\x00")
        with patch.object(worker.time, "monotonic", return_value=100), patch.object(worker, "finish_command") as finish:
            worker.process_audio()
            finish.assert_called_once_with("")

    def test_transcription_preserves_completed_segments(self):
        recognizer = Mock()
        recognizer.AcceptWaveform.side_effect = [True, False]
        recognizer.Result.return_value = '{"text":"hey iris"}'
        recognizer.FinalResult.return_value = '{"text":"open chrome"}'
        with patch.object(worker, "make_recognizer", return_value=recognizer):
            self.assertEqual(worker.transcribe_audio([b"a", b"b"]), "hey iris open chrome")

    def test_missing_model_never_loads_current_directory(self):
        with patch.object(worker.sys, "argv", ["worker.py"]), patch.object(worker, "send") as send:
            self.assertEqual(worker.main(), 2)
            self.assertIn("missing", send.call_args.kwargs["message"])


if __name__ == "__main__":
    unittest.main()
