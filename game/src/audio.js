// Tiny WebAudio bleeps, no audio files: a kick thock, a rising charge whine, a goal
// whistle and a save thud. Everything is guarded: no AudioContext, no sound, no crash.
// The context is created on the first user gesture, never during a screenshot run.
let context = null;

function ensure() {
  if (context) return context;
  try {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    context = new Ctor();
  } catch {
    return null;
  }
  return context;
}

function tone(freq, dur, type, gain, slideTo) {
  const ctx = ensure();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') void ctx.resume();
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    amp.gain.setValueAtTime(gain, ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  } catch {
    // Sound is garnish: a failure here never breaks the game.
  }
}

export function unlockAudio() {
  ensure();
}

export function playKick(power) {
  tone(150 + power * 120, 0.09, 'square', 0.12);
}

export function playPass() {
  tone(520, 0.07, 'sine', 0.1, 760);
}

export function playGoal() {
  tone(880, 0.16, 'sine', 0.16);
  setTimeout(() => tone(1174, 0.3, 'sine', 0.16), 140);
}

export function playSave() {
  tone(220, 0.12, 'triangle', 0.16, 110);
}

export function playWhistle() {
  tone(2200, 0.35, 'square', 0.06);
  setTimeout(() => tone(2200, 0.35, 'square', 0.06), 420);
}
