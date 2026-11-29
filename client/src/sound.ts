const tracks = {
  intro: new URL('./audio/on-air.mp3', import.meta.url).href,
  groove: new URL('./audio/thinking.mp3', import.meta.url).href,
  tense: new URL('./audio/final-ten.mp3', import.meta.url).href,
};
type Track = keyof typeof tracks;
type Music = { kind: 'intro' } | { kind: 'round'; start: number; end: number };
type Effect = 'tap' | 'tick' | 'win' | 'wrong' | 'bonus' | 'victory';
let ctx: AudioContext | undefined;
let master: GainNode | undefined;
let enabled = true;
let music: Music | null = null;
let revision = 0;
let introPlayed = false;
const buffers = new Map<Track, Promise<AudioBuffer>>();
const songs = new Set<AudioBufferSourceNode>();
const effects = new Set<OscillatorNode>();

function stopSources(
  sources: Set<AudioBufferSourceNode> | Set<OscillatorNode>,
) {
  for (const source of sources) source.stop();
  sources.clear();
}

export function unlock() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = enabled ? 1 : 0;
      master.connect(ctx.destination);
      ctx.onstatechange = syncMusic;
      document.addEventListener('visibilitychange', syncMusic);
      syncMusic();
    }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch {
    /* The game can run without an audio device. */
  }
}

export function setAudioEnabled(value: boolean) {
  if (enabled === value) return;
  enabled = value;
  if (master && ctx) master.gain.setValueAtTime(value ? 1 : 0, ctx.currentTime);
  if (!value) stopSources(effects);
  syncMusic();
}

function load(track: Track, context: AudioContext) {
  let buffer = buffers.get(track);
  if (!buffer) {
    buffer = fetch(tracks[track])
      .then((response) => {
        if (!response.ok) throw Error('Music unavailable');
        return response.arrayBuffer();
      })
      .then((bytes) => context.decodeAudioData(bytes))
      .catch((error: unknown) => {
        buffers.delete(track);
        throw error;
      });
    buffers.set(track, buffer);
  }
  return buffer;
}

// Fetch/decode ahead of the switch, then schedule on the audio clock.
// A late download or a restored tab enters at the current point in the round.
async function schedule(
  track: Track,
  token: number,
  begin?: number,
  end?: number,
) {
  const context = ctx!;
  try {
    const buffer = await load(track, context);
    if (token !== revision || !master || context.state !== 'running') return;
    const now = Date.now();
    if (end !== undefined && now >= end) return;
    const at = context.currentTime + Math.max(0, (begin ?? now) - now) / 1000;
    const offset = Math.max(0, now - (begin ?? now)) / 1000;
    const source = context.createBufferSource();
    const envelope = context.createGain();
    const volume = track === 'intro' ? 0.68 : 0.46;
    source.buffer = buffer;
    source.loop = track !== 'intro';
    source.connect(envelope).connect(master);
    envelope.gain.setValueAtTime(0, at);
    const stop =
      end === undefined
        ? at + buffer.duration
        : context.currentTime + (end - now) / 1000;
    const edge = Math.min(0.025, (stop - at) / 3);
    envelope.gain.linearRampToValueAtTime(volume, at + edge);
    envelope.gain.setValueAtTime(volume, stop - edge);
    envelope.gain.linearRampToValueAtTime(0, stop);
    source.onended = () => {
      songs.delete(source);
      source.disconnect();
      envelope.disconnect();
    };
    source.start(at, offset % buffer.duration);
    source.stop(stop);
    songs.add(source);
    if (track === 'intro') introPlayed = true;
  } catch {
    /* Music loading is independent of the game clock. */
  }
}

function syncMusic() {
  const token = ++revision;
  stopSources(songs);
  if (!enabled || !music || document.hidden || ctx?.state !== 'running') return;
  if (music.kind === 'intro') {
    if (!introPlayed) void schedule('intro', token);
    return;
  }
  const switchAt = Math.max(music.start, music.end - 10_000);
  if (Date.now() < switchAt)
    void schedule('groove', token, music.start, switchAt);
  void schedule('tense', token, switchAt, music.end);
}

export function setMusic(next: Music | null) {
  music = next;
  syncMusic();
}

export function play(kind: Effect, sound: boolean) {
  if (
    !sound ||
    !enabled ||
    !ctx ||
    !master ||
    ctx.state !== 'running' ||
    document.hidden
  )
    return;
  const notes = {
    tap: [490],
    tick: [320],
    win: [523.25, 659.25, 783.99, 1046.5],
    wrong: [246.94, 196, 138.59],
    bonus: [310, 520, 780],
    victory: [392, 494, 587, 784],
  }[kind];
  const context = ctx;
  const output = master;
  notes.forEach((hz, i) => {
    const osc = context.createOscillator(),
      gain = context.createGain();
    const t = context.currentTime + i * 0.11;
    const duration =
      i === notes.length - 1 && (kind === 'win' || kind === 'wrong')
        ? 0.32
        : 0.1;
    osc.type =
      kind === 'wrong' ? 'sawtooth' : kind === 'win' ? 'triangle' : 'square';
    osc.frequency.setValueAtTime(hz, t);
    if (kind === 'wrong')
      osc.frequency.exponentialRampToValueAtTime(hz * 0.86, t + duration);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(
      kind === 'win' ? 0.19 : 0.05,
      t + 0.009,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(output);
    osc.onended = () => {
      effects.delete(osc);
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(t);
    osc.stop(t + duration);
    effects.add(osc);
  });
}
