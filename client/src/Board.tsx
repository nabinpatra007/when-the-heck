import { useEffect, useState, type CSSProperties } from 'react';
import type { Card, Snapshot } from '../../shared/game';
import { play } from './sound';
export const tutorialCards = [
  { id: 'a', title: 'The original iPhone goes on sale' },
  { id: 'b', title: 'The Eiffel Tower is inaugurated' },
  { id: 'c', title: 'The Titanic sinks on its maiden voyage' },
  { id: 'd', title: 'Mary Shelley’s Frankenstein is first published' },
];
export function Verdict({ correct }: { correct: boolean }) {
  return (
    <span className={'verdict ' + (correct ? 'right' : 'wrong')} role="status">
      <b aria-hidden="true">{correct ? '✓' : '✕'}</b>
      {correct ? 'Correct!' : 'Wrong!'}
    </span>
  );
}
export function Board({
  cards,
  initial,
  locked,
  ownCorrect = null,
  disabled,
  submit,
  sound,
}: {
  cards: Card[];
  initial: string[];
  locked: boolean;
  ownCorrect?: boolean | null;
  disabled: boolean;
  submit: (ids: string[]) => void;
  sound: boolean;
}) {
  const [ids, set] = useState(initial);
  const chosen = locked ? initial : ids,
    closed = locked || disabled;
  function tap(id: string) {
    if (closed) return;
    play('tap', sound);
    set((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (closed || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      const i = 'abcd'.indexOf(e.key.toLowerCase());
      if (e.key.length === 1 && i >= 0) tap(cards[i].id);
      else if (e.key === 'Escape') set([]);
      else if (e.key === 'Backspace') set((v) => v.slice(0, -1));
      else if (e.key === 'Enter' && ids.length === 4) submit(ids);
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  return (
    <>
      <h2 aria-live="polite">
        {locked
          ? 'Locked in!'
          : [
              'Which happened first?',
              'Which happened next?',
              'And then what?',
              'Which happened last?',
              'Ready to lock it in?',
            ][chosen.length]}
      </h2>
      <div className="rankmeta">
        EARLIEST → LATEST <b>{chosen.length} / 4</b>
      </div>
      <div className="events">
        {cards.map((c, i) => {
          const n = chosen.indexOf(c.id);
          return (
            <button
              key={c.id}
              className={'event ' + (n >= 0 ? 'selected' : '')}
              aria-pressed={n >= 0}
              disabled={closed}
              onClick={() => tap(c.id)}
            >
              <kbd>{'ABCD'[i]}</kbd>
              <strong>{c.title}</strong>
              {n >= 0 && <b className="stamp">{n + 1}</b>}
            </button>
          );
        })}
      </div>
      <div className="controls">
        <button
          disabled={closed || !ids.length}
          onClick={() => set(ids.slice(0, -1))}
        >
          ↶ Undo
        </button>
        <button disabled={closed || !ids.length} onClick={() => set([])}>
          Reset
        </button>
        {locked && ownCorrect !== null ? (
          <Verdict correct={ownCorrect} />
        ) : (
          <button
            className="primary"
            disabled={closed || ids.length !== 4}
            onClick={() => submit(ids)}
          >
            {locked ? 'Locked in!' : 'Lock it in!'}
          </button>
        )}
      </div>
    </>
  );
}
export function Scoreboard({ s }: { s: Snapshot }) {
  return (
    <div className="scoreboard">
      {s.players.map((p, i) => (
        <div key={p.id} className={'player p' + i}>
          <small>{p.id === s.you ? 'YOU' : p.bot ? 'COMPUTER' : 'RIVAL'}</small>
          <b>{p.name}</b>
          <strong key={p.score}>{String(p.score).padStart(2, '0')}</strong>
        </div>
      ))}
      <span>VS</span>
    </div>
  );
}
export function Reveal({ s }: { s: Snapshot }) {
  const h = s.history.at(-1)!;
  const mine = h.results.find((x) => x.id === s.you)!;
  return (
    <>
      {mine.time === null ? (
        <h2>Time flies!</h2>
      ) : (
        <div className={mine.correct ? 'round-verdict' : 'round-verdict wobble'}>
          <Verdict correct={mine.correct} />
        </div>
      )}
      <ol className="timeline">
        {h.cards.map((c, i) => (
          <li
            style={
              {
                animationDelay: i * 30 + 'ms',
                '--from-row': c.initialPosition - i,
              } as CSSProperties
            }
            key={c.id}
          >
            <b>{c.year < 0 ? Math.abs(c.year) + ' BCE' : c.year}</b> {c.title}
          </li>
        ))}
      </ol>
      <div className="answers">
        {h.results.map((r) => (
          <div key={r.id}>
            <b>{s.players.find((p) => p.id === r.id)?.name}</b>
            <span>
              {r.correct
                ? '✓ Correct'
                : r.time === null
                  ? 'Time expired'
                  : '× Incorrect'}{' '}
              · +{r.points} pts
            </span>
            <small>
              {r.time === null ? '—' : (r.time / 1000).toFixed(2) + ' s'} ·{' '}
              {r.order
                .map((id) => h.cards.findIndex((c) => c.id === id) + 1)
                .join(' → ') || 'No answer'}
            </small>
          </div>
        ))}
      </div>
      <p className="fact">
        <b>Did you know?</b> {h.fact}{' '}
        <a href={h.source} target="_blank" rel="noreferrer">
          Source ↗
        </a>
      </p>
    </>
  );
}
