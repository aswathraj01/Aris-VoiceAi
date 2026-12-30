'use strict';

function voiceSetup(offline, refresh) {
  let running = false;
  let message = '';
  function start(launch) {
    if (offline || running) return;
    running = true;
    message = 'Setting up local speech...';
    refresh();
    let done = false;
    function finish(success) {
      if (done) return;
      done = true;
      running = false;
      message = success ? 'Setup complete. Enable the microphone when ready.'
        : 'Voice setup failed. Check Python and network access, then retry.';
      refresh();
    }
    try {
      launch().once('error', () => finish(false)).once('exit', code => finish(code === 0));
    } catch { finish(false); }
  }
  return { start, get running() { return running; }, get message() { return message; } };
}
module.exports = { voiceSetup };
