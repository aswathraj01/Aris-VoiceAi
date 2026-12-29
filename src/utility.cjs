'use strict';

const numbers = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
function operand(word) {
  if (/^\d{1,6}$/.test(word)) return Number(word);
  const n = numbers.indexOf(word);
  return n < 0 ? null : n;
}

function utility(text, now = new Date()) {
  const q = text.toLowerCase().trim().replace(/[?!.]+$/, '').replace(/\s+/g, ' ');
  if (/^(help|what can you do|offline help)$/.test(q)) {
    return 'Ask what time it is, say what is the date, or try calculate six times seven. Try set a timer for five minutes, timer status, or cancel timer. Say stop to return to wake mode, or turn microphone off to stop listening.';
  }
  if (/^(what time is it|tell me the time|what is the time)$/.test(q)) {
    return now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  if (/^(what is (the date|today'?s date)|what day is it|what day is it today|tell me the date)$/.test(q)) {
    return now.toLocaleDateString('en-US', { dateStyle: 'full' });
  }
  const match = /^(?:calculate |what is |what's )?(\w+) (plus|minus|times|multiplied by|divided by) (\w+)$/.exec(q);
  const hint = 'Try calculate six times seven. Use two whole numbers from zero to twenty, or up to six digits each.';
  if (!match) return /^calculate\b/.test(q) ? hint : null;
  const a = operand(match[1]), b = operand(match[3]);
  if (a === null || b === null) return q.startsWith('calculate ') ? hint : null;
  if (match[2] === 'divided by' && !b) return 'I cannot divide by zero.';
  const result = match[2] === 'plus' ? a + b : match[2] === 'minus' ? a - b :
    match[2] === 'divided by' ? a / b : a * b;
  const rounded = Number(result.toFixed(6));
  return (rounded === result ? 'The answer is ' : 'Approximately ') + rounded + '.';
}

function control(text) {
  const phrase = text.toLowerCase().trim().replace(/[?!.]+$/, '');
  if (/^(stop|cancel|cancel turn|go to sleep)$/.test(phrase)) return 'cancel';
  if (/^turn (the )?microphone off$/.test(phrase)) return 'off';
  return null;
}

module.exports = { utility, control };
