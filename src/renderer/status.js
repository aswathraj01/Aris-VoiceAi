const labels = {
  idle: ['Microphone off', 'Enable “Microphone wake word” from the tray'],
  armed: ['Wake word on', 'Say “Hey A.R.I.S.” or “Hey Iris” to start a request'],
  listening: ['Listening', 'Wake word heard. Say your request.'],
  thinking: ['Thinking', 'Processing on this computer'],
  working: ['Working', 'Running an approved task'],
  speaking: ['Speaking', 'Responding to you'],
  interrupted: ['Interrupted', 'Returning to wake mode'],
  paused: ['Voice unavailable', 'Voice service needs attention']
};

const statusNode = document.getElementById('status');
const detailNode = document.getElementById('detail');
const messageNode = document.getElementById('message');
const panel = document.querySelector('.panel');

function renderStatus(status) {
  status = typeof status === 'string' && Object.hasOwn(labels, status) ? status : 'paused';
  const [label, detail] = labels[status];
  statusNode.textContent = label;
  if (!detailNode.dataset.custom) detailNode.textContent = detail;
  panel.dataset.state = status;
  if (status !== 'speaking') stopMouth();
}

function renderDetail(detail) {
  detailNode.dataset.custom = 'true';
  detailNode.textContent = String(detail || '').slice(0, 110);
}

function renderMessage(message) {
  messageNode.textContent = String(message || '').slice(0, 180);
  messageNode.hidden = !message;
}

window.aris.getStatus().then(renderStatus).catch(() => renderStatus('idle'));
window.aris.getDetail().then(renderDetail).catch(() => {});
window.aris.onStatus(renderStatus);
window.aris.onDetail(renderDetail);
window.aris.onMessage(renderMessage);

const avatar = document.getElementById('avatar');
function renderMic(enabled) {
  avatar.setAttribute('aria-label', 'ARIS menu, microphone ' + (enabled ? 'on' : 'off'));
}
window.aris.onMic(renderMic);
window.aris.mic('state').then(renderMic);
avatar.onclick = () => window.aris.mic('menu');
avatar.oncontextmenu = event => {
  event.preventDefault();
  window.aris.mic('menu');
};
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') window.aris.mic('cancel');
});

const mouth = document.getElementById('mouth');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
let frame;
function stopMouth() {
  cancelAnimationFrame(frame);
  mouth.setAttribute('height', '1');
  mouth.setAttribute('y', '20');
}
reduced.addEventListener('change', stopMouth);
window.aris.onPlayback(levels => {
  stopMouth();
  if (reduced.matches || !levels.length || panel.dataset.state !== 'speaking') return;
  const start = performance.now();
  function draw() {
    const index = Math.floor((performance.now() - start) / 60);
    if (index >= levels.length || panel.dataset.state !== 'speaking') return stopMouth();
    const height = levels[index] + 1;
    if (Number(mouth.getAttribute('height')) !== height) {
      mouth.setAttribute('height', String(height));
      mouth.setAttribute('y', height > 2 ? '19' : '20');
    }
    frame = requestAnimationFrame(draw);
  }
  draw();
});
