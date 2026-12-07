import type { ReactNode } from 'react';
import { topics, topicNames, type Topic } from '../../shared/topics';
import type { Pack } from '../../shared/game';
export const packNames: Record<Pack, string> = {
  india: 'India',
  world: 'Rest of the World',
};

export type Mode = 'buddy' | 'quick' | 'solo' | 'daily';
const drawing: Record<Exclude<Mode, 'daily'>, ReactNode> = {
  buddy: (
    <>
      <path d="M14 29c4-6 12-6 17-2l8 8-5 6-7-5-8 7-12-9z" fill="#f6ddb2" />
      <path
        d="m28 26 9-4 15 9-10 13c-2 3-5 2-7 0L22 33l-3 3c-4 3-7-1-4-4l6-6z"
        fill="#ffedc9"
      />
      <path d="m4 26 7-8 10 6-9 15-9-5zm43-3 6-4 8 12-6 6z" fill="#dd5b38" />
      <path d="m29 35 9 8m-15-4 7 6M28 14l-2-6m9 5 4-6" fill="none" />
    </>
  ),
  quick: (
    <>
      <path d="M35 4 10 34h15l-5 21 32-35H35z" fill="#ffb428" />
      <path d="m39 6-9 19h9L25 43" fill="none" />
      <path d="M6 17h11M4 24h8m33 18h11m-7-8h10" fill="none" />
    </>
  ),
  solo: (
    <>
      <path
        d="M18 10h28l-3 16q-2 10-11 12-10-2-12-12zm-1 4H8q0 15 14 15m24-15h10q0 15-14 15"
        fill="#f4c542"
      />
      <path d="M32 38v8m-12 6h24l-4-6H24z" fill="#f19979" />
      <path d="m32 15 2 5 6 1-5 3 1 6-4-3-5 3 1-6-4-3 6-1z" fill="#ffedc9" />
    </>
  ),
};
export function Sketch({ mode }: { mode: Mode }) {
  return (
    <svg className="sketch" viewBox="0 0 64 60" aria-hidden="true">
      <g
        stroke="#26221c"
        strokeWidth="2.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {drawing[mode === 'daily' ? 'solo' : mode]}
      </g>
    </svg>
  );
}
export function Landing({
  signedIn,
  choose,
  pack,
  setPack,
  topic,
  setTopic,
}: {
  signedIn: boolean;
  choose: (m: Mode) => void;
  pack: Pack;
  setPack: (p: Pack) => void;
  topic: Topic;
  setTopic: (t: Topic) => void;
}) {
  return (
    <>
      <section className="poster">
        <div className="rays" />
        <div className="posterCopy">
          <span className="onair">
            <i /> ON AIR
          </span>
          <h1>
            WHEN THE
            <br />
            <strong>HECK?!</strong>
          </h1>
          <div className="tagline">Think Fast. Beat the Past.</div>
        </div>
        <div className="art">
          <b className="spark s1">✦</b>
          <b className="spark s2">✧</b>
          <b className="spark s3">✦</b>
          <img
            src="/host.webp"
            alt="A grinning vintage television host with a star-tipped antenna"
          />
        </div>
        <div className="checker" />
      </section>
      <section className="modes">
        <div className="sectionTitle">
          <span>✦</span>
          <h2>Choose your mode</h2>
          <div />
        </div>
        <div className="preferences">
          <fieldset className="pack-selector">
            <legend>Region</legend>
            <div className="tabs">
              {(['india', 'world'] as const).map((value) => (
                <button
                  key={value}
                  aria-pressed={pack === value}
                  onClick={() => setPack(value)}
                >
                  {packNames[value]}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="topic-selector">
            <legend>Topic</legend>
            <div className="tabs">
              {topics.map((value) => (
                <button
                  key={value}
                  aria-pressed={topic === value}
                  onClick={() => setTopic(value)}
                >
                  {topicNames[value]}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="modeGrid">
          {(
            [
              [
                'daily',
                'Daily Challenge',
                'The same five rounds for everyone today.',
                'Play today',
              ],
              [
                'buddy',
                'Beat Your Buddy',
                'Invite a friend to a private showdown.',
                'Play with a friend',
              ],
              [
                'quick',
                'Quick Clash',
                'Go head-to-head with a random rival.',
                'Find a rival',
              ],
              [
                'solo',
                'Single Player',
                signedIn
                  ? 'Match the years and beat your personal best.'
                  : 'Play five rounds. Your score lasts for this run.',
                signedIn ? 'Play solo' : 'Play as guest',
              ],
            ] as const
          ).map(([m, title, desc, cta]) => (
            <button className={'mode ' + m} key={m} onClick={() => choose(m)}>
              <span className="modeBody">
                <Sketch mode={m} />
                <strong>{title}</strong>
                <span>{desc}</span>
              </span>
              <span className="modeFoot">
                {cta}
                <b>→</b>
              </span>
            </button>
          ))}
        </div>
      </section>
      <footer>
        <a href="/about">Privacy &amp; credits</a>
      </footer>
      <div className="ticker">
        <span>★</span> 5 ROUNDS <span>✦</span> 40 SECONDS PER ROUND{' '}
        <span>✦</span> 1–2 PLAYERS <span>★</span>
      </div>
    </>
  );
}
