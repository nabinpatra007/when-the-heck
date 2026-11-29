let ctx: AudioContext | undefined;
export function unlock() {
  try {
    ctx ??= new AudioContext();
    void ctx.resume().catch(() => {});
  } catch {
    /* Audio is optional. */
  }
}
export function play(
  kind: 'tap' | 'tick' | 'win' | 'wrong' | 'bonus' | 'victory',
  enabled: boolean,
) {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  const notes = {
    tap: [490],
    tick: [320],
    win: [420, 540, 740],
    wrong: [145, 105],
    bonus: [310, 520, 780],
    victory: [392, 494, 587, 784],
  }[kind];
  notes.forEach((hz, i) => {
    const a = ctx!,
      osc = a.createOscillator(),
      gain = a.createGain(),
      t = a.currentTime + i * 0.12;
    osc.type = kind === 'wrong' ? 'sawtooth' : 'square';
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.035, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(gain).connect(a.destination);
    osc.start(t);
    osc.stop(t + 0.12);
  });
}
