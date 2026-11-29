import type { ReactNode } from 'react';
export type Mode = 'buddy' | 'quick' | 'bot';
const drawing: Record<Mode, ReactNode> = {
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
  bot: (
    <>
      <path d="M32 13v-6" />
      <circle cx="32" cy="5" r="3" fill="#ee7643" />
      <rect x="9" y="16" width="46" height="34" rx="8" fill="#f6d49b" />
      <rect x="14" y="21" width="36" height="16" rx="5" fill="#286d68" />
      <circle cx="24" cy="28" r="3" fill="#ffe6a8" />
      <circle cx="40" cy="28" r="3" fill="#ffe6a8" />
      <path d="M25 42h14M5 25v12m54-12v12" fill="none" />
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
        {drawing[mode]}
      </g>
    </svg>
  );
}
export function Landing({ choose }: { choose: (m: Mode) => void }) {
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
        <div className="modeGrid">
          {(
            [
              [
                'buddy',
                'Beat Your Buddy',
                'Invite a friend to a private showdown.',
                'Play a friend',
              ],
              [
                'quick',
                'Quick Clash',
                'Go head-to-head with a random rival.',
                'Find a rival',
              ],
              [
                'bot',
                'Beat the Bot',
                'Test your timing against the machine.',
                'Play the bot',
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
      <div className="ticker">
        <span>★</span> 5 ROUNDS <span>✦</span> 40 SECONDS PER ROUND{' '}
        <span>✦</span> 2 PLAYERS <span>★</span>
      </div>
    </>
  );
}
