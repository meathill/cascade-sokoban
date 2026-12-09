let audio: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

function context(): AudioContext | null {
  if (!enabled || typeof window === 'undefined') return null;
  audio ??= new AudioContext();
  if (audio.state === 'suspended') void audio.resume();
  return audio;
}

function blip(
  frequency: number,
  duration: number,
  type: OscillatorType = 'sine',
  volume = 0.1,
  slide = 0,
  delay = 0,
): void {
  const ctx = context();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  if (slide !== 0) {
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(40, frequency + slide),
      start + duration,
    );
  }
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration);
}

export const sfx = {
  click(): void {
    blip(620, 0.06, 'triangle', 0.07);
  },
  fly(): void {
    blip(480, 0.13, 'sine', 0.08, 320);
  },
  step(): void {
    blip(190, 0.07, 'sine', 0.09, -70);
  },
  push(): void {
    blip(150, 0.1, 'triangle', 0.09, -50);
  },
  crush(): void {
    blip(240, 0.16, 'square', 0.06, -160);
    blip(880, 0.12, 'triangle', 0.06, 300, 0.05);
  },
  fail(): void {
    blip(220, 0.4, 'sawtooth', 0.06, -140);
  },
  buy(): void {
    blip(880, 0.09, 'triangle', 0.08);
    blip(1320, 0.16, 'triangle', 0.08, 0, 0.08);
  },
  win(): void {
    [523, 659, 784, 1047].forEach((frequency, index) => {
      blip(frequency, 0.24, 'triangle', 0.09, 0, index * 0.11);
    });
  },
};
