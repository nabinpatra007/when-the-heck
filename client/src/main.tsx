import { resultCard, shareText } from './share';
import { rating, duelHeadline } from '../../shared/ratings';
import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { io, type Socket } from 'socket.io-client';
import type {
  Commands,
  Pack,
  ServerEvents,
  Snapshot,
  Notices,
} from '../../shared/game';
import { AccountPanel, useAccountStatus } from './AccountPanel';
import { PlayerMenu } from './PlayerMenu';
import { topics, topicNames, type Topic } from '../../shared/topics';
import { Landing, Sketch, packNames, type Mode } from './Landing';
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
  daily: 'Daily Challenge',
  buddy: 'Beat Your Buddy',
  quick: 'Quick Clash',
  solo: 'Single Player',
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
    [pack, setPack] = useState<Pack>(
      localStorage.getItem('pack') === 'india' ? 'india' : 'world',
    ),
    [topic, setTopic] = useState<Topic>(
      () => topics.find((t) => t === localStorage.getItem('topic')) ?? 'random',
    ),
    [secondChance, setSecondChance] = useState(false),
    [editRound, setEditRound] = useState(''),
    [queue, enqueue] = useState(false),
    [online, connect] = useState(false),
    [musicEnabled, toggleMusic] = useState(
      localStorage.getItem('music') === 'on',
    ),
    [sound, mute] = useState(localStorage.getItem('sound') !== 'off'),
    [msg, notify] = useState(''),
    [now, tick] = useState(Date.now()),
    [busy, pending] = useState(false);
  const profile = useAccountStatus(s?.phase === 'final');
  const refreshProfile = profile.refresh;
  const clock = useRef(0),
    active = useRef(false),
    modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    void fetch('/api/metric/visit', {
      method: 'POST',
      credentials: 'omit',
    }).catch(() => {});
    function update(v: Snapshot) {
      if (!v.retryAvailable) setEditRound('');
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
    socket.on('disconnect', (reason) => {
      connect(false);
      pending(false);
      enqueue(false);
      if (!active.current && reason !== 'io client disconnect')
        notify('Connection lost. Reconnecting…');
    });
    socket.on('room_created', (seat) =>
      sessionStorage.setItem('seat', JSON.stringify(seat)),
    );
    notices.forEach((n) => socket.on(n, update));
    socket.on('result_saved', () => {
      refreshProfile();
      notify('Result saved.');
    });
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
    function syncSession(event: StorageEvent) {
      if (event.key === 'profile-change') {
        refreshProfile();
        socket.disconnect().connect();
      }
    }
    window.addEventListener('storage', syncSession);
    socket.connect();
    return () => {
      window.removeEventListener('storage', syncSession);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [refreshProfile]);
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
      play(
        s.round === 5 && !s.solo && remaining === 3 ? 'bonus' : 'tick',
        sound,
      );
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
  function sessionChanged() {
    refreshProfile();
    socket.disconnect().connect();
    localStorage.setItem('profile-change', String(Date.now()));
  }
  function start(e: React.FormEvent) {
    e.preventDefault();
    if (!online || busy) return;
    notify('');
    localStorage.setItem('nickname', name.trim());
    pending(true);
    if (mode === 'solo' || mode === 'daily')
      socket.emit('create_room', {
        name: name.trim() || 'Player',
        solo: true,
        secondChance: mode === 'solo' && secondChance,
        daily: mode === 'daily',
        pack,
        topic,
      });
    else if (mode === 'quick') socket.emit('find_match', { name, pack, topic });
    else if (join) socket.emit('join_room', { name, code });
    else socket.emit('create_room', { name, pack, topic });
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
  const currentPack = s?.pack ?? pack,
    currentTopic = s?.topic ?? topic;
  const account = profile.status?.account;
  const best = account
    ? (account.bests.find(
        (b) => b.pack === currentPack && b.topic === currentTopic,
      )?.score ?? 0)
    : null;
  const guestKey = s ? 'guest-comparison-' + s.pack + '-' + s.topic : '';
  const [guestBaseline, setGuestBaseline] = useState(0);
  useEffect(() => {
    if (!s?.solo || !s.resultId || !profile.status || account) return;
    const key = guestKey,
      previous = Number(localStorage.getItem(key)) || 0;
    const last = localStorage.getItem(key + '-run');
    if (last === s.resultId) {
      setGuestBaseline(Number(localStorage.getItem(key + '-before')) || 0);
      return;
    }
    setGuestBaseline(previous);
    localStorage.setItem(key + '-before', String(previous));
    localStorage.setItem(key + '-run', s.resultId);
    localStorage.setItem(key, String(Math.max(previous, s.players[0].score)));
  }, [s?.resultId, profile.status, guestKey, account]);
  const baseline = account ? (s?.previousBest ?? 0) : guestBaseline;
  const result =
    s?.phase === 'results'
      ? s.history.at(-1)?.results.find((entry) => entry.id === s.you)
      : undefined;
  const matched =
    s?.phase === 'playing'
      ? s.ownMatched
      : result && result.time !== null
        ? result.order.filter((id, i) => id === s?.history.at(-1)?.cards[i]?.id)
            .length
        : null;
  const demoMatches = demo?.filter((id, i) => id === 'dbca'[i]).length;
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
  const answerCue =
    demoMatches !== undefined
      ? demoMatches === 4
      : matched == null
        ? null
        : matched === 4;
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
            <img src="/question-tv.svg" alt="" />
            <span>WHEN THE HECK?!</span>
          </div>
          <div className="navRight">
            {!s && !mode && !tutorial && (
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
            <PlayerMenu
              name={name}
              saveName={(value) => {
                setName(value);
                localStorage.setItem('nickname', value);
              }}
              best={best}
              category={
                packNames[s?.pack ?? pack] +
                ' · ' +
                topicNames[s?.topic ?? topic]
              }
              sound={sound}
              music={musicEnabled}
              toggleSound={() => {
                unlock();
                setAudioEnabled(!sound);
                mute(!sound);
                localStorage.setItem('sound', sound ? 'off' : 'on');
                play('tap', !sound);
              }}
              toggleMusic={() => {
                unlock();
                toggleMusic(!musicEnabled);
                localStorage.setItem('music', musicEnabled ? 'off' : 'on');
              }}
              sessionChanged={sessionChanged}
              profile={profile}
              leaveLabel={s ? (s.solo ? 'Leave run' : 'Leave room') : undefined}
              leave={home}
            />
          </div>
        </div>
      </header>
      <main>
        {!s ? (
          <>
            <Landing
              signedIn={!!account}
              pack={pack}
              topic={topic}
              setTopic={(value) => {
                setTopic(value);
                localStorage.setItem('topic', value);
              }}
              setPack={(value) => {
                setPack(value);
                localStorage.setItem('pack', value);
              }}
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
          <section
            className={'game ' + (s.round === 5 && !s.solo ? 'bonus' : '')}
          >
            <div className="gameTop">
              {s.dailyNumber && <strong>When the Heck #{s.dailyNumber}</strong>}
              <span>
                {s.phase === 'lobby'
                  ? 'Private green room'
                  : s.phase === 'final'
                    ? 'Championship results'
                    : 'ROUND ' + s.round + ' / 5'}{' '}
                · {packNames[s.pack]} · {topicNames[s.topic]}
              </span>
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
                <button
                  onClick={() =>
                    shareText(
                      'Play a round of When the Heck?! with me. ' +
                        location.origin +
                        '/?room=' +
                        s.code,
                      copy,
                    )
                  }
                >
                  Share invite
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
                {s.solo ? (
                  <div className="solo-score">
                    <span>
                      Correct guesses <b>{me?.score} / 20</b>
                    </span>
                    {account && (
                      <span>
                        Personal best <b>{best} / 20</b>
                      </span>
                    )}
                  </div>
                ) : (
                  <Scoreboard s={s} />
                )}
                {s.round === 5 && !s.solo && s.phase !== 'final' && (
                  <div className="bonusbar">
                    ★ DOUBLE TROUBLE! · 2× POINTS ★
                  </div>
                )}
                {matched != null && <Verdict key={s.round} matched={matched} />}
                {s.phase === 'countdown' && (
                  <div className="count">
                    <span>Get ready, contestants!</span>
                    <h1 key={remaining}>{remaining || 'GO!'}</h1>Match each year
                    to its event.
                  </div>
                )}
                {s.phase === 'playing' && (
                  <>
                    {!me?.locked && (
                      <svg
                        className={
                          'round-bezel' + (remaining <= 10 ? ' urgent' : '')
                        }
                        aria-hidden="true"
                      >
                        <rect
                          x="0"
                          y="0"
                          width="100%"
                          height="100%"
                          rx="10"
                          pathLength="100"
                          strokeDasharray="100"
                          strokeDashoffset={
                            100 *
                            (1 -
                              Math.min(
                                1,
                                remaining /
                                  Math.ceil((s.deadline - s.start) / 1000),
                              ))
                          }
                        />
                      </svg>
                    )}
                    <div className="clockline">
                      <div
                        className={
                          'timer-ring' + (remaining <= 10 ? ' urgent' : '')
                        }
                        role="progressbar"
                        aria-label="Round time remaining"
                        aria-valuemin={0}
                        aria-valuemax={Math.ceil((s.deadline - s.start) / 1000)}
                        aria-valuenow={remaining}
                        aria-valuetext={remaining + ' seconds'}
                      >
                        <b>{remaining}s</b>
                      </div>
                    </div>
                    {s.retryAvailable && editRound !== s.code + s.round && (
                      <div className="controls">
                        <button
                          onClick={() =>
                            socket.emit('keep_answer', { round: s.round })
                          }
                        >
                          Keep score
                        </button>
                        <button onClick={() => setEditRound(s.code + s.round)}>
                          Try again (−1 point)
                        </button>
                      </div>
                    )}
                    <Board
                      key={s.round + '-' + editRound}
                      cards={s.cards}
                      years={s.years}
                      initial={s.ownOrder}
                      locked={
                        !!me?.locked &&
                        !(s.retryAvailable && editRound === s.code + s.round)
                      }
                      disabled={!online || remaining === 0 || busy}
                      sound={sound}
                      submit={(ids) => {
                        pending(true);
                        socket.emit('submit_answer', { ids, round: s.round });
                      }}
                    />
                    {!s.solo && (
                      <p className="status" role="status">
                        {rival?.locked
                          ? '✓ Rival locked in'
                          : 'Your rival is digging through history…'}
                      </p>
                    )}
                  </>
                )}
                {s.phase === 'results' && <Reveal s={s} />}
                {s.phase === 'final' && (
                  <div className="final">
                    {s.practiceRival && <p>You raced a practice rival.</p>}
                    {s.canSave &&
                      (!account ? (
                        <details>
                          <summary>
                            Sign up to save this result and start a streak.
                          </summary>
                          <AccountPanel
                            open
                            playing={false}
                            profile={profile}
                            sessionChanged={sessionChanged}
                          />
                        </details>
                      ) : (
                        <button onClick={() => socket.emit('save_result', {})}>
                          Save this result
                        </button>
                      ))}
                    <div className="confetti" aria-hidden="true">
                      ✦ ★ ✷ ★ ✦
                    </div>
                    <h1>
                      {s.solo
                        ? rating(me?.score ?? 0)
                        : duelHeadline(s.winner, s.you, me?.score ?? 0)}
                    </h1>
                    <h2>
                      {s.solo
                        ? me?.score + ' of 20 years matched'
                        : winner
                          ? winner.name +
                            ' wins' +
                            (s.forfeit ? ' by forfeit!' : '!')
                          : 'It’s a draw!'}
                    </h2>
                    {s.solo && (
                      <p className="best-comparison">
                        {(me?.score ?? 0) > baseline
                          ? 'New personal best!'
                          : (me?.score ?? 0) === baseline
                            ? 'Personal best matched'
                            : baseline -
                              (me?.score ?? 0) +
                              ' points off your best'}
                        {!account ? ' on this device' : ''}
                      </p>
                    )}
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
                              {h.round === 5 && !s.solo
                                ? 'Double Trouble'
                                : h.round}
                            </td>
                            {h.results.map((r) => (
                              <td key={r.id}>
                                {r.points}
                                {r.speedRating !== undefined && (
                                  <small> · Speed {r.speedRating}/100</small>
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                        {!s.solo &&
                          ['Correct rounds', 'Avg. correct time'].map(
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
                          shareText(
                            resultCard(
                              s,
                              account?.currentStreak ?? 0,
                              location.origin,
                            ),
                            copy,
                          )
                        }
                      >
                        Share result
                      </button>
                      <button
                        className="primary"
                        disabled={
                          !!s.dailyNumber ||
                          me?.ready ||
                          (!s.solo && !rival?.online) ||
                          !online
                        }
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
              event, or tap the year and then the event. In Single Player, every
              correct year earns one point toward your score out of 20. In a
              duel, one match earns 1 point and two earn 2. Match all four for
              10 points and a chance at a speed bonus. All duel points double
              in the final round.
            </p>
            {demo ? (
              <>
                <Verdict matched={demoMatches!} />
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
              {mode === 'daily' && (
                <p>
                  One account attempt per UTC day. Finish all five rounds for a
                  score out of 20.
                </p>
              )}
              {mode !== 'daily' && !(mode === 'buddy' && join) && (
                <p>
                  {packNames[pack]} · {topicNames[topic]}
                  {mode === 'solo' && account
                    ? ' · Personal best: ' + best + '/20'
                    : ''}
                </p>
              )}
              {mode === 'quick' && !account ? (
                <>
                  <AccountPanel
                    open
                    playing={false}
                    profile={profile}
                    sessionChanged={sessionChanged}
                  />
                  <button
                    onClick={() => {
                      choose('solo');
                      notify('');
                    }}
                  >
                    Play solo as a guest
                  </button>
                </>
              ) : queue ? (
                <>
                  <p className="waiting">Searching for a rival…</p>
                  <button onClick={close}>Cancel search</button>{' '}
                  <button
                    className="primary"
                    onClick={() => {
                      socket.emit('cancel_matchmaking', {});
                      enqueue(false);
                      choose('solo');
                    }}
                  >
                    Play solo instead
                  </button>
                </>
              ) : (
                <form onSubmit={start}>
                  {mode === 'solo' && (
                    <label>
                      <input
                        type="checkbox"
                        checked={secondChance}
                        onChange={(e) => setSecondChance(e.target.checked)}
                      />{' '}
                      Second chance · retry once for one fewer point
                    </label>
                  )}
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
                      required={mode !== 'solo' && mode !== 'daily'}
                      maxLength={20}
                      placeholder={
                        mode === 'solo' ? 'Player (optional)' : 'Your nickname'
                      }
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
                  <button className="primary" disabled={busy || !online}>
                    {!online
                      ? 'Connecting…'
                      : busy
                        ? 'Tuning in…'
                        : mode === 'quick'
                          ? 'Find a rival →'
                          : mode === 'daily'
                            ? 'Start daily challenge →'
                            : mode === 'solo'
                              ? 'Start solo run →'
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
