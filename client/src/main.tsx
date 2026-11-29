import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { io, type Socket } from 'socket.io-client';
import type {
  Commands,
  ServerEvents,
  Snapshot,
  Notices,
} from '../../shared/game';
import { Landing, Sketch, type Mode } from './Landing';
import { Board, Scoreboard, Reveal, Verdict, tutorialCards } from './Board';
import { play, unlock, setAudioEnabled, setMusic } from './sound';
import '@fontsource/bungee/latin-400.css';
import '@fontsource/space-mono/latin-700.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-700.css';
import './style.css';
const socket: Socket<ServerEvents, Commands> = io({ autoConnect: false });
const invite =
  new URLSearchParams(location.search).get('room')?.toUpperCase() ?? '';
const labels = {
  buddy: 'Beat Your Buddy',
  quick: 'Quick Clash',
  bot: 'Beat the Bot',
};
const notices: Notices[] = [
  'room_updated',
  'player_joined',
  'match_found',
  'countdown_started',
  'round_started',
  'opponent_submitted',
  'submission_accepted',
  'round_ended',
  'scores_updated',
  'match_ended',
  'player_disconnected',
];
function App() {
  const [s, state] = useState<Snapshot | null>(null),
    [mode, choose] = useState<Mode | null>(invite ? 'buddy' : null),
    [tutorial, teach] = useState(false),
    [demo, setDemo] = useState<string[] | null>(null),
    [join, setJoin] = useState(!!invite),
    [code, setCode] = useState(invite),
    [name, setName] = useState(localStorage.getItem('nickname') ?? ''),
    [level, difficulty] = useState<'easy' | 'medium' | 'hard'>('medium'),
    [queue, enqueue] = useState(false),
    [online, connect] = useState(false),
    [musicEnabled, toggleMusic] = useState(
      localStorage.getItem('music') !== 'off',
    ),
    [sound, mute] = useState(localStorage.getItem('sound') !== 'off'),
    [msg, notify] = useState(''),
    [now, tick] = useState(Date.now()),
    [busy, pending] = useState(false);
  const clock = useRef(0),
    active = useRef(false),
    modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    function update(v: Snapshot) {
      active.current = true;
      state(v);
      pending(false);
      choose(null);
      teach(false);
      enqueue(false);
      clock.current = v.now - Date.now();
      tick(v.now);
      notify('');
    }
    socket.on('connect', () => {
      connect(true);
      const previous = sessionStorage.getItem('seat');
      if (previous) socket.emit('reconnect_player', JSON.parse(previous));
    });
    socket.on('disconnect', () => {
      connect(false);
      pending(false);
      enqueue(false);
      if (!active.current) notify('Connection lost. Reconnecting…');
    });
    socket.on('room_created', (seat) =>
      sessionStorage.setItem('seat', JSON.stringify(seat)),
    );
    notices.forEach((n) => socket.on(n, update));
    socket.on('queued', () => {
      pending(false);
      enqueue(true);
    });
    socket.on('game_error', (e) => {
      pending(false);
      enqueue(false);
      notify(e.message);
      if (e.expired) {
        sessionStorage.removeItem('seat');
        state(null);
        active.current = false;
      }
    });
    socket.connect();
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);
  useEffect(() => {
    if (s?.phase !== 'countdown' && s?.phase !== 'playing') return;
    const t = setInterval(() => tick(Date.now() + clock.current), 90);
    return () => clearInterval(t);
  }, [s?.phase]);
  const remaining = s
    ? Math.max(
        0,
        Math.ceil(
          ((s.phase === 'countdown' ? s.start : s.deadline) - now) / 1000,
        ),
      )
    : 0;
  useEffect(() => {
    if (s?.phase === 'countdown')
      play(s.round === 5 && remaining === 3 ? 'bonus' : 'tick', sound);
  }, [s?.phase, s?.round, remaining, sound]);
  useEffect(() => {
    if (s?.phase === 'final') play('victory', sound);
    if (
      s?.phase === 'results' &&
      s.history.at(-1)?.results.find((entry) => entry.id === s.you)?.time ===
        null
    )
      play('wrong', sound);
  }, [s?.phase]); // One jingle per transition.
  useEffect(() => {
    if (mode || tutorial) modal.current?.showModal();
    else modal.current?.close();
  }, [mode, tutorial]);
  function home() {
    if (s && !online) {
      sessionStorage.removeItem('seat');
    } else if (s || queue) socket.emit('leave_room', {});
    active.current = false;
    sessionStorage.removeItem('seat');
    state(null);
    enqueue(false);
    pending(false);
    teach(false);
    setDemo(null);
    choose(null);
    notify('');
    history.replaceState(null, '', location.pathname);
  }
  function close() {
    if (busy) return;
    if (queue) socket.emit('cancel_matchmaking', {});
    enqueue(false);
    choose(null);
    teach(false);
    setDemo(null);
    notify('');
  }
  function start(e: React.FormEvent) {
    e.preventDefault();
    if (!online || busy) return;
    notify('');
    localStorage.setItem('nickname', name.trim());
    pending(true);
    if (mode === 'bot') socket.emit('create_room', { name, bot: level });
    else if (mode === 'quick') socket.emit('find_match', { name });
    else if (join) socket.emit('join_room', { name, code });
    else socket.emit('create_room', { name });
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify('Copied to clipboard!');
    } catch {
      notify(value);
    }
  }
  const me = s?.players.find((p) => p.id === s.you),
    rival = s?.players.find((p) => p.id !== s.you),
    winner = s?.players.find((p) => p.id === s.winner);
  const result =
    s?.phase === 'results'
      ? s.history.at(-1)?.results.find((entry) => entry.id === s.you)
      : undefined;
  const verdict =
    s?.phase === 'playing'
      ? s.ownCorrect
      : result && result.time !== null
        ? result.correct
        : null;
  useEffect(() => {
    setAudioEnabled(sound);
  }, [sound]);
  const intro = !demo && (!s || s.phase === 'lobby');
  const musicStart =
    s?.phase === 'playing' && !me?.locked && online ? s.start : undefined;
  const musicEnd = musicStart !== undefined ? s?.deadline : undefined;
  useEffect(() => {
    if (!musicEnabled) return;
    if (intro) setMusic({ kind: 'intro' });
    else if (musicStart !== undefined && musicEnd !== undefined) {
      setMusic({
        kind: 'round',
        start: musicStart - clock.current,
        end: musicEnd - clock.current,
      });
    }
    return () => setMusic(null);
  }, [intro, musicStart, musicEnd, musicEnabled]);
  const answerCue = demo ? demo.join('') === 'dbca' : verdict;
  const cueKey =
    typeof answerCue === 'boolean'
      ? demo
        ? 'tutorial'
        : s?.code + '/' + s?.round
      : null;
  const lastCue = useRef<string | null>(null);
  useEffect(() => {
    if (cueKey && cueKey !== lastCue.current)
      play(answerCue ? 'win' : 'wrong', sound);
    lastCue.current = cueKey;
  }, [cueKey, answerCue, sound]);
  const alert = msg && (
    <p className="notice" role="status">
      {msg}
    </p>
  );
  return (
    <div onPointerDown={unlock} onPointerUp={unlock} onKeyDown={unlock}>
      <header>
        <div className="nav">
          <div className="brand">
            <img src="/tv-question-mark.svg" alt="" />
            <span>WHEN THE HECK?!</span>
          </div>
          <div className="navRight">
            {!s && (
              <button
                className="how"
                onClick={() => {
                  teach(true);
                  setDemo(null);
                }}
              >
                <b>?</b> How to play
              </button>
            )}
            <button
              className="sound"
              aria-label={sound ? 'Mute sound' : 'Unmute sound'}
              title={sound ? 'Mute sound' : 'Unmute sound'}
              onClick={() => {
                unlock();
                setAudioEnabled(!sound);
                mute(!sound);
                localStorage.setItem('sound', sound ? 'off' : 'on');
                play('tap', !sound);
              }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor" />
                {sound ? (
                  <path d="M16 8q4 4 0 8m3-11q7 7 0 14" />
                ) : (
                  <path d="m16 9 6 6m0-6-6 6" />
                )}
              </svg>
            </button>
          </div>
        </div>
      </header>
      <main>
        {!s ? (
          <>
            <Landing
              choose={(m) => {
                choose(m);
                setJoin(false);
                notify('');
                play('tap', sound);
              }}
            />
            {!mode && !tutorial && alert}
          </>
        ) : (
          <section className={'game ' + (s.round === 5 ? 'bonus' : '')}>
            <div className="gameTop">
              <span>
                {s.phase === 'lobby'
                  ? 'Private green room'
                  : s.phase === 'final'
                    ? 'Championship results'
                    : 'ROUND ' + s.round + ' / 5'}
              </span>
              <button onClick={home}>Leave room ↗</button>
            </div>
            {!online && (
              <p role="status">
                Signal interrupted. Reconnecting to your seat…
              </p>
            )}
            {rival && !rival.online && <p>Rival disconnected.</p>}
            {s.phase === 'lobby' ? (
              <>
                <h1>Green room</h1>
                <p>Share this room code with your rival.</p>
                <strong className="roomcode">{s.code}</strong>
                <button
                  onClick={() => copy(location.origin + '/?room=' + s.code)}
                >
                  Copy invitation link
                </button>
                <ul className="roster">
                  {s.players.map((p) => (
                    <li key={p.id}>
                      {p.name}{' '}
                      <b>
                        {!p.online
                          ? 'Offline'
                          : p.ready
                            ? '✓ Ready'
                            : 'Connected'}
                      </b>
                    </li>
                  ))}
                  {!rival && (
                    <li className="waiting">Waiting for your opponent…</li>
                  )}
                </ul>
                <button
                  className="primary"
                  disabled={!online || me?.ready}
                  onClick={() => socket.emit('player_ready', {})}
                >
                  {me?.ready ? 'Ready!' : 'I’m ready →'}
                </button>
              </>
            ) : (
              <>
                <Scoreboard s={s} />
                {s.round === 5 && s.phase !== 'final' && (
                  <div className="bonusbar">
                    ★ DOUBLE TROUBLE! · 2× POINTS ★
                  </div>
                )}
                {typeof verdict === 'boolean' && (
                  <Verdict key={s.round} correct={verdict} />
                )}
                {s.phase === 'countdown' && (
                  <div className="count">
                    <span>Get ready, contestants!</span>
                    <h1 key={remaining}>{remaining || 'GO!'}</h1>Match each year
                    to its event.
                  </div>
                )}
                {s.phase === 'playing' && (
                  <>
                    <div className="clockline">
                      <b>{remaining}s</b>
                      <button
                        className="music-toggle"
                        disabled={!sound}
                        aria-label={
                          musicEnabled && sound ? 'Mute music' : 'Unmute music'
                        }
                        aria-pressed={sound && musicEnabled}
                        onClick={() => {
                          toggleMusic(!musicEnabled);
                          localStorage.setItem(
                            'music',
                            musicEnabled ? 'off' : 'on',
                          );
                        }}
                      >
                        ♫ Music {sound && musicEnabled ? 'on' : 'off'}
                      </button>
                      <progress
                        value={Math.max(0, s.deadline - now)}
                        max={s.deadline - s.start}
                      />
                    </div>
                    <Board
                      key={s.round}
                      cards={s.cards}
                      years={s.years}
                      initial={s.ownOrder}
                      locked={!!me?.locked}
                      disabled={!online || remaining === 0 || busy}
                      sound={sound}
                      submit={(ids) => {
                        pending(true);
                        socket.emit('submit_answer', { ids, round: s.round });
                      }}
                    />
                    <p className="status" role="status">
                      {rival?.locked
                        ? '✓ Rival locked in'
                        : 'Your rival is digging through history…'}
                    </p>
                  </>
                )}
                {s.phase === 'results' && <Reveal s={s} />}
                {s.phase === 'final' && (
                  <div className="final">
                    <div className="confetti" aria-hidden="true">
                      ✦ ★ ✷ ★ ✦
                    </div>
                    <h1>
                      {winner ? 'History legend!' : 'Great minds think alike!'}
                    </h1>
                    <h2>
                      {winner
                        ? winner.name +
                          ' wins' +
                          (s.forfeit ? ' by forfeit!' : '!')
                        : 'It’s a draw!'}
                    </h2>
                    <table>
                      <thead>
                        <tr>
                          <th>Round</th>
                          {s.players.map((p) => (
                            <th key={p.id}>{p.name}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {s.history.map((h) => (
                          <tr key={h.round}>
                            <td>
                              {h.round === 5 ? 'Double Trouble' : h.round}
                            </td>
                            {h.results.map((r) => (
                              <td key={r.id}>{r.points}</td>
                            ))}
                          </tr>
                        ))}
                        {['Correct rounds', 'Avg. correct time'].map(
                          (label, i) => (
                            <tr key={label}>
                              <th>{label}</th>
                              {s.players.map((p) => {
                                const correct = s.history.flatMap((h) =>
                                  h.results.filter(
                                    (r) => r.id === p.id && r.correct,
                                  ),
                                );
                                return (
                                  <td key={p.id}>
                                    {i
                                      ? correct.length
                                        ? (
                                            correct.reduce(
                                              (a, r) => a + r.time!,
                                              0,
                                            ) /
                                            correct.length /
                                            1000
                                          ).toFixed(2) + 's'
                                        : '—'
                                      : correct.length}
                                  </td>
                                );
                              })}
                            </tr>
                          ),
                        )}
                      </tbody>
                    </table>
                    <div className="controls">
                      <button onClick={home}>Home</button>
                      {s.forfeit && winner?.id === s.you && (
                        <button
                          onClick={() => socket.emit('return_to_lobby', {})}
                        >
                          Back to lobby
                        </button>
                      )}
                      <button
                        onClick={() =>
                          copy(
                            'When the Heck?! ' +
                              s.players
                                .map((p) => p.name + ' ' + p.score)
                                .join(' vs ') +
                              (winner
                                ? ' · ' + winner.name + ' wins!'
                                : ' · Draw!'),
                          )
                        }
                      >
                        Share result
                      </button>
                      <button
                        className="primary"
                        disabled={me?.ready || !rival?.online || !online}
                        onClick={() => socket.emit('request_rematch', {})}
                      >
                        {me?.ready ? 'Waiting for rival…' : 'One more time?'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
            {alert}
          </section>
        )}
      </main>
      <dialog
        aria-label={
          tutorial ? 'How to play' : mode ? labels[mode] : 'Game setup'
        }
        ref={modal}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <div className="dialogTop">
          <span>{tutorial ? 'Practice reel' : 'Contestant entrance'}</span>
          <button aria-label="Close" disabled={busy} onClick={close}>
            ×
          </button>
        </div>
        {tutorial ? (
          <>
            <h2>How to play</h2>
            <p>
              Match four years to four events in 40 seconds. Drag a year onto an
              event, or tap the year and then the event. All four matches must
              be correct to score. The first correct player earns 10 points.
              Round five doubles the stakes.
            </p>
            {demo ? (
              <>
                <Verdict correct={demo.join('') === 'dbca'} />
                <ol className="timeline">
                  {[
                    '1818 · Frankenstein is first published',
                    '1889 · Eiffel Tower inauguration',
                    '1912 · The Titanic sinks',
                    '2007 · The original iPhone goes on sale',
                  ].map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ol>
                <button className="primary" onClick={close}>
                  Got it!
                </button>
              </>
            ) : (
              <Board
                cards={tutorialCards}
                years={[1818, 1889, 1912, 2007]}
                initial={[]}
                locked={false}
                disabled={false}
                submit={setDemo}
                sound={sound}
              />
            )}
          </>
        ) : (
          mode && (
            <>
              <Sketch mode={mode} />
              <h2>{labels[mode]}</h2>
              {queue ? (
                <>
                  <p className="waiting">
                    Searching for another human contestant…
                  </p>
                  <button onClick={close}>Cancel search</button>{' '}
                  <button
                    className="primary"
                    onClick={() => {
                      socket.emit('cancel_matchmaking', {});
                      enqueue(false);
                      choose('bot');
                    }}
                  >
                    Play a computer instead
                  </button>
                </>
              ) : (
                <form onSubmit={start}>
                  {mode === 'buddy' && (
                    <div className="tabs">
                      {['Create room', 'Join room'].map((v, i) => (
                        <button
                          type="button"
                          key={v}
                          aria-pressed={join === !!i}
                          onClick={() => setJoin(!!i)}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  )}
                  <label>
                    Contestant nickname
                    <input
                      required
                      maxLength={20}
                      placeholder="Your nickname"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      autoComplete="nickname"
                    />
                  </label>
                  {mode === 'buddy' && join && (
                    <label>
                      Room code
                      <input
                        required
                        minLength={6}
                        maxLength={6}
                        value={code}
                        onChange={(e) => setCode(e.target.value.toUpperCase())}
                      />
                    </label>
                  )}
                  {mode === 'bot' && (
                    <fieldset>
                      <legend>Bot difficulty</legend>
                      <div className="tabs">
                        {(['easy', 'medium', 'hard'] as const).map((x) => (
                          <button
                            type="button"
                            key={x}
                            aria-pressed={level === x}
                            onClick={() => difficulty(x)}
                          >
                            {x}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  <button className="primary" disabled={busy || !online}>
                    {!online
                      ? 'Connecting…'
                      : busy
                        ? 'Tuning in…'
                        : mode === 'quick'
                          ? 'Find a rival →'
                          : mode === 'bot'
                            ? 'Start showdown →'
                            : join
                              ? 'Join room →'
                              : 'Create room →'}
                  </button>
                </form>
              )}
            </>
          )
        )}
        {alert}
      </dialog>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
