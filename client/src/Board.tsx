import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Card, Snapshot } from '../../shared/game';
import { play } from './sound';
export const tutorialCards = [
  { id: 'a', title: 'The original iPhone goes on sale' },
  { id: 'b', title: 'The Eiffel Tower is inaugurated' },
  { id: 'c', title: 'The Titanic sinks on its maiden voyage' },
  { id: 'd', title: 'Mary Shelley’s Frankenstein is first published' },
];
const outcomes = {
  0: { color: 'wrong', text: 'No matches' },
  1: { color: 'one', text: 'One match' },
  2: { color: 'half', text: 'Half right!' },
  4: { color: 'right', text: 'Perfect!' },
} as const;

export function Verdict({ matched }: { matched: number }) {
  const outcome = outcomes[matched as keyof typeof outcomes];
  const [spotlight, setSpotlight] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setSpotlight(false), 1300);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className={'round-verdict' + (spotlight ? ' spotlight' : '')}>
      <span className={'verdict ' + outcome.color} role="status">
        <strong>{matched} / 4</strong>
        <span>{outcome.text}</span>
      </span>
    </div>
  );
}
export function Board({
  cards,
  years,
  initial,
  locked,
  disabled,
  submit,
  sound,
}: {
  cards: Card[];
  years: number[];
  initial: string[];
  locked: boolean;
  disabled: boolean;
  submit: (ids: string[]) => void;
  sound: boolean;
}) {
  // Each slot holds the event assigned to that year. A complete row is already
  // in the canonical year order used by the server for scoring and reconnects.
  const empty = () => years.map(() => '');
  const [history, setHistory] = useState<string[][]>(() => [
    initial.length === years.length ? [...initial] : empty(),
  ]);
  const slots = locked ? initial : history[history.length - 1];
  const [selected, select] = useState<number | null>(null);
  const pointer = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [drag, setDrag] = useState<{
    slot: number;
    x: number;
    y: number;
    over?: string;
  } | null>(null);
  const closed = locked || disabled;
  const matched = slots.filter(Boolean).length;
  const label = (year: number) =>
    year < 0 ? Math.abs(year) + ' BCE' : String(year);

  function assign(slot: number, id: string) {
    if (closed) return;
    const next = [...slots];
    const old = slots.indexOf(id);
    if (old >= 0 && old !== slot) next[old] = '';
    next[slot] = id;
    if (slots[slot] !== id) {
      setHistory([...history, next]);
      play('tap', sound);
    }
    select(null);
  }
  function target(id: string) {
    if (closed) return;
    if (selected !== null) assign(selected, id);
    else if (slots.includes(id)) {
      setHistory([
        ...history,
        slots.map((value) => (value === id ? '' : value)),
      ]);
    }
  }
  function undo() {
    setHistory(history.length > 1 ? history.slice(0, -1) : history);
    select(null);
  }
  function reset() {
    setHistory([empty()]);
    select(null);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector('.player-menu[open]')) return;
      if (
        closed ||
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (/^[1-4]$/.test(e.key)) select(Number(e.key) - 1);
      else if (/^[a-d]$/i.test(e.key))
        target(cards['abcd'.indexOf(e.key.toLowerCase())].id);
      else if (e.key === 'Escape') reset();
      else if (e.key === 'Backspace') undo();
      else if (
        e.key === 'Enter' &&
        matched === 4 &&
        !(e.target instanceof HTMLButtonElement)
      )
        submit(slots);
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  function hit(x: number, y: number) {
    return document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-event]')
      ?.dataset.event;
  }
  return (
    <>
      <h2>{locked ? 'Locked in!' : 'Match the years'}</h2>
      <div className="rankmeta">
        <span>
          {locked ? 'YOUR MATCHES' : 'Drag a year, or tap year → event'}
        </span>
        <b aria-live="polite">{matched} / 4</b>
      </div>
      <div className="year-bank" aria-label="Year choices">
        {years.map((year, i) => (
          <button
            key={year}
            className={'year-chip' + (slots[i] ? ' placed' : '')}
            aria-pressed={selected === i}
            aria-description={
              slots[i]
                ? 'Assigned to ' + cards.find((c) => c.id === slots[i])?.title
                : 'Available year'
            }
            disabled={closed}
            onClick={(e) => {
              // Keyboard and assistive activation have no pointer sequence.
              if (e.detail === 0) select(selected === i ? null : i);
            }}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return;
              pointer.current = { x: e.clientX, y: e.clientY, moved: false };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const start = pointer.current;
              if (
                !e.isPrimary ||
                !start ||
                closed ||
                !e.currentTarget.hasPointerCapture(e.pointerId)
              )
                return;
              if (
                !start.moved &&
                Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6
              )
                return;
              start.moved = true;
              select(i);
              setDrag({
                slot: i,
                x: e.clientX,
                y: e.clientY,
                over: hit(e.clientX, e.clientY),
              });
            }}
            onPointerUp={(e) => {
              if (!e.isPrimary) return;
              if (pointer.current?.moved) {
                const id = hit(e.clientX, e.clientY);
                if (id && cards.some((card) => card.id === id)) assign(i, id);
                else select(null);
              } else if (pointer.current && !closed) {
                select(selected === i ? null : i);
              }
              pointer.current = null;
              setDrag(null);
            }}
            onPointerCancel={() => {
              pointer.current = null;
              setDrag(null);
              select(null);
            }}
            onLostPointerCapture={() => {
              if (pointer.current?.moved) {
                select(null);
              }
              pointer.current = null;
              setDrag(null);
            }}
          >
            {label(year)}
          </button>
        ))}
      </div>
      {drag && !closed && (
        <span
          className="drag-year"
          aria-hidden="true"
          style={{ left: drag.x, top: drag.y }}
        >
          {label(years[drag.slot])}
        </span>
      )}
      <div className="events">
        {cards.map((c, i) => {
          const slot = slots.indexOf(c.id);
          return (
            <button
              key={c.id}
              data-event={c.id}
              className={
                'event' +
                (slot >= 0 ? ' selected' : '') +
                (drag?.over === c.id ? ' drop-target' : '')
              }
              disabled={closed}
              onClick={() => target(c.id)}
            >
              <kbd>{'ABCD'[i]}</kbd>
              <strong>{c.title}</strong>
              <span className="year-slot">
                {slot >= 0 ? label(years[slot]) : 'Year'}
              </span>
            </button>
          );
        })}
      </div>
      <div className="controls">
        <button disabled={closed || history.length < 2} onClick={undo}>
          ↶ Undo
        </button>
        <button
          disabled={closed || (!matched && selected === null)}
          onClick={reset}
        >
          Reset
        </button>
        <button
          className="primary"
          disabled={closed || matched !== 4}
          onClick={() => submit(slots)}
        >
          {locked ? 'Locked in!' : 'Lock it in!'}
        </button>
      </div>
    </>
  );
}
export function Scoreboard({ s }: { s: Snapshot }) {
  return (
    <div className="scoreboard">
      {s.players.map((p, i) => (
        <div key={p.id} className={'player p' + i}>
          <small>{p.id === s.you ? 'YOU' : 'RIVAL'}</small>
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
      {mine.time === null && <h2>Time flies!</h2>}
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
            {h.results.map((result) => {
              const chosen = h.cards[result.order.indexOf(c.id)]?.year;
              return (
                <small className="placement" key={result.id}>
                  {result.id === s.you ? 'You' : 'Rival'} ·{' '}
                  {chosen === undefined
                    ? 'No placement'
                    : (chosen === c.year ? '✓ Correct' : '× Incorrect') +
                      ' · ' +
                      (chosen < 0 ? Math.abs(chosen) + ' BCE' : chosen)}
                </small>
              );
            })}
          </li>
        ))}
      </ol>
      <div className="answers">
        {h.results.map((r) => (
          <div key={r.id}>
            <b>{s.players.find((p) => p.id === r.id)?.name}</b>
            <span>
              {s.solo && r.time !== null
                ? 'Years matched: ' +
                  r.order.filter((id, i) => id === h.cards[i].id).length +
                  '/4'
                : r.correct
                  ? '✓ Correct'
                  : r.time === null
                    ? 'Time expired'
                    : r.points > 0
                      ? 'Partial credit'
                      : '× Incorrect'}{' '}
              · +{r.points} pts{' '}
              {r.speedBonus !== undefined && (
                <small>
                  {r.points - r.speedBonus} base + {r.speedBonus} speed
                </small>
              )}
              {r.speedRating !== undefined && (
                <small>Speed {r.speedRating}/100</small>
              )}
            </span>
            <small>
              {r.time === null ? '—' : (r.time / 1000).toFixed(2) + ' s'}
              {!s.solo && ' · '}
              {!s.solo &&
                (r.time === null
                  ? 'No answer'
                  : r.order.filter((id, i) => id === h.cards[i].id).length +
                    ' / 4 matched')}
            </small>
          </div>
        ))}
      </div>
      {h.handAccuracy && (
        <p className="fact">
          <b>{h.handAccuracy.percent}% of players get this hand right.</b> Based
          on {h.handAccuracy.plays} human{' '}
          {h.handAccuracy.plays === 1 ? 'play' : 'plays'} of these four events.
        </p>
      )}
      <p className="fact">
        <b>Did you know?</b> {h.fact}{' '}
        <a href={h.source} target="_blank" rel="noreferrer">
          Source ↗
        </a>
        {h.reportRef && (
          <small>
            <a href={'/report/' + h.reportRef} target="_blank" rel="noreferrer">
              Report a mistake
            </a>
          </small>
        )}
      </p>
    </>
  );
}
