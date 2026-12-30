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
        worker.wake_audio_buffer = []

    def test_wake_grammar_does_not_accept_ordinary_phrase(self):
        self.assertIsNone(worker.wake_tail("here is the answer"))
        self.assertIsNone(worker.wake_tail("[unk] iris"))
        self.assertIsNone(worker.wake_tail("talk to iris"))
        self.assertEqual(worker.wake_tail("hey aris open chrome"), "open chrome")
        self.assertEqual(worker.wake_tail("iris"), "")

    def test_bare_name_cannot_dispatch_a_command_or_wake_on_a_sentence(self):
        for grammar in ("iris", "hey iris", "hey iris [unk]"):
            for speech in ("iris is a flower", "aris open chrome", "iris stop"):
                self.assertIsNone(worker.confirm_wake(grammar, speech))
        self.assertEqual(worker.confirm_wake("iris", "iris"), "")
        self.assertEqual(worker.confirm_wake("hey iris [unk]", "hey iris stop"), "stop")

    def test_candidate_requires_exact_grammar(self):
        for phrase in ("iris", "hey aris", "[unk] hey iris", "hey iris [unk]"):
            self.assertTrue(worker.wake_candidate(phrase), phrase)
        for phrase in ("[unk]", "[unk] [unk] iris", "hey irish", "iris [unk]", "hey iris open chrome"):
            self.assertFalse(worker.wake_candidate(phrase), phrase)

    def test_spelled_name_requires_greeting_and_never_dispatches_a_command(self):
        for full in ("hey a r i s", "a a r i s"):
            self.assertEqual(worker.confirm_wake("hey iris", full), "")
            self.assertIsNone(worker.confirm_wake("iris", full))
            self.assertIsNone(worker.confirm_wake("hey iris", full + " open chrome"))
        for full in ("harris", "hey harris", "a r i s", "hey or i guess", "hey there's", "hey a r i"):
            self.assertIsNone(worker.confirm_wake("hey iris", full))

    def test_merged_initial_requires_separate_acoustic_confirmation(self):
        for result, expected in ((False, None), (True, "")):
            with patch.object(worker, "confirms_initials", return_value=result):
                self.assertEqual(worker.confirm_wake("hey iris", "hey r i s", [b"fixture"]), expected)
                self.assertIsNone(worker.confirm_wake("hey iris", "hey r i s open chrome", [b"fixture"]))

    def test_full_recognizer_rejects_homophones_and_unknown(self):
        for phrase in ("harris", "hey harris", "hey there", "irish coffee", "hey aries", "[unk] iris", "hey iris [unk] open chrome"):
            self.assertIsNone(worker.wake_tail(phrase), phrase)

    def test_wake_candidates_require_full_confirmation(self):
        for full_text, expected in (("here is the answer", None), ("irish coffee", None),
                                    ("hey iris [unk]", None), ("iris", ""),
                                    ("hey aris open chrome", "open chrome")):
            with self.subTest(full_text=full_text):
                worker.mode = "wake"
                worker.wake_audio_buffer = []
                worker.recognizer = Mock()
                worker.recognizer.AcceptWaveform.return_value = True
                worker.recognizer.Result.return_value = '{"text":"[unk] hey iris"}'
                worker.AUDIO_QUEUE.put(b"audio")
                with patch.object(worker, "transcribe_audio", return_value=full_text) as transcribe, patch.object(worker, "acknowledge_and_listen") as ack, patch.object(worker, "start_conversation") as start, patch.object(worker, "finish_command") as finish, patch.object(worker, "send") as send:
                    worker.process_audio()
                    transcribe.assert_called_once_with([b"audio"])
                    self.assertEqual(worker.wake_audio_buffer, [])
                    if expected is None:
                        self.assertEqual(worker.mode, "wake")
                        ack.assert_not_called()
                        start.assert_not_called()
                        finish.assert_not_called()
                        send.assert_not_called()
                    elif expected == "":
                        ack.assert_called_once()
                        start.assert_not_called()
                        finish.assert_not_called()
                    else:
                        ack.assert_not_called()
                        start.assert_called_once()
                        finish.assert_called_once_with(expected)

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

    def test_blank_endpoints_do_not_reset_conversation_timeout(self):
        for duration in (10, 15, 20):
            worker.mode = "conversation"
            worker.recognizer = Mock()
            worker.recognizer.AcceptWaveform.return_value = True
            worker.recognizer.Result.return_value = '{"text":""}'
            with patch.object(worker, "conversation_timeout_seconds", duration), patch.object(worker, "command_started_at", 0), patch.object(worker, "last_voice_activity_at", 0), patch.object(worker.time, "monotonic") as now, patch.object(worker, "finish_command") as finish, patch.object(worker, "end_conversation") as end:
                now.return_value = duration - 0.1
                worker.AUDIO_QUEUE.put(b"")
                worker.process_audio()
                finish.assert_not_called()
                end.assert_not_called()
                now.return_value = duration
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

    def test_closed_controller_prevents_rearming(self):
        with patch.object(worker.sys, "stdin", []), patch.object(worker, "COMMAND_QUEUE", worker.queue.Queue()), patch.object(worker, "controller_closed", worker.threading.Event()), patch.object(worker, "open_input_stream") as start:
            worker.read_commands()
            self.assertEqual(worker.COMMAND_QUEUE.get_nowait()["action"], "shutdown")
            worker.begin_wake_monitoring()
            worker.begin_command_capture(conversation=True)
            start.assert_not_called()

    def test_failed_speech_disarms_instead_of_reopening_input(self):
        commands = worker.queue.Queue()
        commands.put({"action": "speak", "text": "hello"})
        commands.put({"action": "shutdown"})
        with patch.object(worker, "COMMAND_QUEUE", commands), patch.object(worker.sys, "argv", ["worker.py", "model"]), patch.object(worker.Path, "is_dir", return_value=True), patch.object(worker.threading, "Thread"), patch.object(worker, "speak_text", side_effect=RuntimeError("no output")), patch.object(worker, "open_input_stream") as start, patch.object(worker, "send") as send:
            self.assertEqual(worker.main(), 0)
            start.assert_not_called()
            self.assertFalse(worker.armed)
            self.assertIn("Speech output failed", send.call_args.kwargs["message"])

    def test_invalid_model_stops_before_audio_and_hides_private_paths(self):
        with patch.object(worker.sys, "argv", ["worker.py", "model"]), patch.object(worker.Path, "is_dir", return_value=True), patch.object(worker, "Model", side_effect=RuntimeError("private path")), patch.object(worker, "open_input_stream") as start, patch.object(worker, "send") as send:
            self.assertEqual(worker.main(), 2)
            start.assert_not_called()
            message = send.call_args.kwargs["message"]
            self.assertIn("Set up offline voice", message)
            self.assertNotIn("private path", message)

    def test_setup_probe_checks_both_recognizers_without_capture(self):
        with patch.object(worker.sys, "argv", ["worker.py", "model", "--check-model"]), patch.object(worker.Path, "is_dir", return_value=True), patch.object(worker, "Model"), patch.object(worker, "make_recognizer") as create, patch.object(worker.threading, "Thread") as thread, patch.object(worker, "open_input_stream") as capture, patch.object(worker, "send") as send:
            self.assertEqual(worker.main(), 0)
            self.assertEqual(create.call_count, 2)
            self.assertEqual(create.call_args_list[0].kwargs, {"wake": True})
            self.assertEqual(create.call_args_list[1].kwargs, {})
            send.assert_called_once_with("model_checked")
            create.side_effect = RuntimeError("invalid graph")
            self.assertEqual(worker.main(), 2)
            capture.assert_not_called()
            thread.assert_not_called()

    def test_missing_model_never_loads_current_directory(self):
        with patch.object(worker.sys, "argv", ["worker.py"]), patch.object(worker, "send") as send:
            self.assertEqual(worker.main(), 2)
            self.assertIn("missing", send.call_args.kwargs["message"])


if __name__ == "__main__":
    unittest.main()
