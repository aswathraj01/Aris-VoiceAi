'use strict';

const words = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
function count(value) {
  if (/^\d{1,5}$/.test(value)) return Number(value);
  if (words.includes(value)) return words.indexOf(value);
  const [ten, one] = value.split(' ');
  const tens = ['twenty', 'thirty', 'forty', 'fifty', 'sixty'].indexOf(ten);
  const units = one ? words.indexOf(one) : 0;
  return tens < 0 || units < 0 || units > 9 || one === 'zero' ? 0 : (tens + 2) * 10 + units;
}

function duration(seconds) {
  return [[3600, 'hour'], [60, 'minute'], [1, 'second']].map(([size, label]) => {
    const n = Math.floor(seconds / size);
    seconds %= size;
    return n ? n + ' ' + label + (n === 1 ? '' : 's') : '';
  }).filter(Boolean).join(' ');
}

function createTimer(announce, clock = { now: () => performance.now(), setTimeout, clearTimeout }) {
  let active = null;
  function cancel() {
    if (active) clock.clearTimeout(active.handle);
    active = null;
  }
  function flush() {
    if (!active || clock.now() < active.end) return;
    const due = active;
    active = null;
    if (!announce('Timer finished.')) active = due;
  }
  function command(text) {
    const q = text.toLowerCase().trim().replace(/[?.!]+$/, '').replace(/\s+/g, ' ');
    if (/^(?:cancel|stop) (?:the |my )?timer$/.test(q)) {
      if (!active) return 'No timer is running.';
      cancel();
      return 'Timer cancelled.';
    }
    if (/^(?:timer status|how much time is left(?: on (?:my |the )?timer)?|how long is left on (?:my |the )?timer)$/.test(q)) {
      if (!active) return 'No timer is running.';
      const left = Math.ceil((active.end - clock.now()) / 1000);
      if (left > 0) return duration(left) + ' remaining.';
      cancel();
      return 'Timer finished.';
    }
    if (!/^(?:(?:start|set) (?:a |the )?)?timer\b/.test(q)) return null;
    const match = /^(?:(?:start|set) (?:a |the )?)?timer (?:for )?([a-z0-9]+(?: [a-z]+)?) (second|minute|hour)s?$/.exec(q);
    const seconds = match && count(match[1]) * { second: 1, minute: 60, hour: 3600 }[match[2]];
    if (!seconds || seconds > 86400) return 'Try set a timer for five minutes. Choose one second to twenty four hours.';
    if (active) return 'A timer already exists. Say cancel timer first.';
    const entry = { end: clock.now() + seconds * 1000 };
    active = entry;
    function tick() {
      if (active !== entry) return;
      const left = entry.end - clock.now();
      if (left > 0) entry.handle = clock.setTimeout(tick, left);
      else flush();
    }
    tick();
    return 'Timer set for ' + duration(seconds) + '.';
  }
  return { command, cancel, flush, running: () => Boolean(active) };
}
module.exports = { createTimer };
