import { useRef, useState } from 'react';
import { AccountPanel, type ProfileState } from './AccountPanel';
import { ThemeSelect } from './ThemeSelect';

type Props = {
  name: string;
  saveName: (name: string) => void;
  best: number | null;
  category: string;
  sound: boolean;
  music: boolean;
  toggleSound: () => void;
  toggleMusic: () => void;
  profile: ProfileState;
  sessionChanged: () => void;
  leaveLabel?: string;
  leave: () => void;
};

export function PlayerMenu(props: Props) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(props.name);
  return (
    <>
      <button
        className="menu-trigger"
        aria-haspopup="dialog"
        onClick={() => {
          setDraft(props.name);
          setOpen(true);
          props.profile.refresh();
          panel.current?.showModal();
        }}
      >
        <span aria-hidden="true">☰</span> Menu
      </button>
      <dialog
        onClose={() => setOpen(false)}
        ref={panel}
        className="player-menu"
        aria-label="Player menu"
      >
        <div className="dialogTop">
          <span>Player menu</span>
          <button
            autoFocus
            aria-label="Close menu"
            onClick={() => panel.current?.close()}
          >
            ×
          </button>
        </div>
        <h2>Profile</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const nickname = draft.trim();
            props.saveName(nickname);
            setDraft(nickname);
          }}
        >
          <label htmlFor="profile-nickname">Nickname</label>
          <div className="nickname-row">
            <input
              id="profile-nickname"
              autoComplete="nickname"
              placeholder="Player"
              maxLength={20}
              pattern={String.raw`[\p{L}\p{M}\p{N} .'_\-]*`}
              title="Use letters, numbers, spaces, dots, apostrophes, underscores or hyphens."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button disabled={draft.trim() === props.name}>Save</button>
          </div>
        </form>
        {props.best !== null && (
          <div className="menu-best">
            <span>
              Personal best on this account
              <small>{props.category}</small>
            </span>
            <b>{props.best} / 20</b>
          </div>
        )}
        <AccountPanel
          open={open}
          playing={!!props.leaveLabel}
          profile={props.profile}
          sessionChanged={props.sessionChanged}
        />
        <h2>Settings</h2>
        <div className="menu-row">
          <span>Theme</span>
          <ThemeSelect />
        </div>
        <div className="menu-row">
          <span>All audio</span>
          <button
            aria-label={props.sound ? 'Mute sound' : 'Unmute sound'}
            aria-pressed={props.sound}
            onClick={props.toggleSound}
          >
            {props.sound ? 'On' : 'Off'}
          </button>
        </div>
        <div className="menu-row">
          <span>Music</span>
          <button
            disabled={!props.sound}
            aria-label={
              props.music && props.sound ? 'Mute music' : 'Unmute music'
            }
            aria-pressed={props.music && props.sound}
            onClick={props.toggleMusic}
          >
            {props.music && props.sound ? 'On' : 'Off'}
          </button>
        </div>
        {props.leaveLabel && (
          <button
            className="menu-leave"
            onClick={() => {
              panel.current?.close();
              props.leave();
            }}
          >
            {props.leaveLabel} ↗
          </button>
        )}
        <p>
          <a href="/about" target="_blank" rel="noreferrer">
            Privacy &amp; credits
          </a>
        </p>
      </dialog>
    </>
  );
}
