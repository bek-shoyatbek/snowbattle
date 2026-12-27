import { MAX_NAME_LENGTH, ROOM, cleanName, findMap, type Mode, type PublicRoom, type Room } from '@snowbattle/shared';
import { useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Icon, isIcon, type IconName } from './Icon';
import { isTouchDevice } from './game/touch';
import { logIn, openNewRoom, openRoom, playerName, roomLink, savedPassword } from './net/room';

const MODES: Record<Mode, { icon: IconName; name: string }> = {
  simple: { icon: 'snowball', name: 'Simple' },
  gun: { icon: 'bomb', name: 'Gun' },
};

/** Asks what to call the player. There are no accounts, so this is all there is to logging in. */
export function LogIn() {
  const [name, setName] = useState(playerName);
  return (
    <form
      className="room-menu"
      onSubmit={(event) => {
        event.preventDefault();
        if (cleanName(name)) logIn(cleanName(name));
      }}
    >
      <div className="row">
        <input
          autoFocus
          placeholder="Your name"
          aria-label="Your name"
          autoComplete="nickname"
          spellCheck={false}
          maxLength={MAX_NAME_LENGTH}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit">
          <Icon name="join" />
          Log in
        </button>
      </div>
    </form>
  );
}

/** The public rooms, for joining one. `rooms` is missing until the server has sent them. */
export function PublicRooms({ rooms }: { rooms: PublicRoom[] | undefined }) {
  return (
    <section className="room-menu">
      <h2>Public rooms</h2>
      {!rooms && <Spinner />}
      {rooms?.length === 0 && <p>No rooms yet</p>}
      <ul className="rooms">
        {rooms?.map(({ code, mapId, mode, players }) => (
          <li key={code}>
            <MapName id={mapId} />
            <ModeIcon mode={mode} />
            <Players count={players} />
            {players < ROOM.maxPlayers ? (
              <a className="button" href={roomLink({ code, mapId, mode, locked: false, isPublic: true })}>
                <Icon name="join" />
                Join
              </a>
            ) : (
              <span className="full">Full</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Makes a room and opens it. */
export function NewRoom() {
  const [mode, setMode] = useState<Mode>('simple');
  const [isPublic, setPublic] = useState(false);
  const [password, setPassword] = useState('');
  return (
    <section className="room-menu">
      <h2>New room</h2>
      <div className="row">
        {ROOM.modes.map((id) => (
          <label className="button" key={id}>
            <input type="radio" name="mode" checked={mode === id} onChange={() => setMode(id)} />
            <Icon name={MODES[id].icon} />
            {MODES[id].name}
          </label>
        ))}
      </div>
      <div className="row">
        <label className="button">
          <input type="radio" name="who" checked={!isPublic} onChange={() => setPublic(false)} />
          <Icon name="lock" />
          Private
        </label>
        <label className="button">
          <input type="radio" name="who" checked={isPublic} onChange={() => setPublic(true)} />
          <Icon name="globe" />
          Public
        </label>
      </div>
      {!isPublic && (
        <div className="row">
          <PasswordField
            placeholder="Password (optional)"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
      )}
      <div className="row maps">
        {ROOM.mapIds.map((id) => (
          <button
            type="button"
            key={id}
            aria-label={`Make a room: ${findMap(id)!.name}`}
            onClick={() => openNewRoom(id, mode, isPublic, isPublic ? '' : password.trim())}
          >
            <MapName id={id} />
          </button>
        ))}
      </div>
    </section>
  );
}

/** Asks for the password of the room in the link. */
export function PasswordForm({ room, wrong }: { room: Room; wrong: boolean }) {
  const [password, setPassword] = useState('');
  return (
    <form
      className="room-menu"
      onSubmit={(event) => {
        event.preventDefault();
        if (password.trim()) openRoom(room, password.trim());
      }}
    >
      <p role="status">{wrong && 'Wrong password'}</p>
      <div className="row">
        <PasswordField
          placeholder="Password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <button type="submit">
          <Icon name="join" />
          Join
        </button>
      </div>
      <div className="row">
        <ExitButton />
      </div>
    </form>
  );
}

function MapName({ id }: { id: string }) {
  return (
    <span className="with-icon">
      {isIcon(id) && <Icon name={id} />}
      {findMap(id)?.name ?? id}
    </span>
  );
}

/** An older server sends no mode, as a deploy puts the page online first. */
function ModeIcon({ mode = 'simple' }: { mode?: Mode }) {
  return (
    <span role="img" aria-label={`${MODES[mode].name} mode`}>
      <Icon name={MODES[mode].icon} />
    </span>
  );
}

export function Players({ count }: { count: number }) {
  return (
    <span className="with-icon players" role="img" aria-label={`${count} of ${ROOM.maxPlayers} players`}>
      <Icon name="players" />
      {count}/{ROOM.maxPlayers}
    </span>
  );
}

export function Spinner() {
  return <span className="spinner" role="status" aria-label="Connecting to the server" />;
}

/** Leaves the room. While playing, the exit button opens the menu with this one, so nobody leaves by accident. */
function ExitButton() {
  return (
    <a className="button leave" href="/">
      <Icon name="leave" />
      Exit
    </a>
  );
}

/** Shows what is typed, because it is a password to tell friends and not a personal one. */
function PasswordField(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      aria-label={props.placeholder}
      maxLength={ROOM.maxPasswordLength}
      autoCapitalize="none"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
    />
  );
}

interface InviteProps {
  room: Room;
  mode: Mode;
  online: number;
  full: boolean;
  /** Goes next to the exit button. */
  children: ReactNode;
}

/** Shows the link of the room to send to friends. */
export function Invite({ room, mode, online, full, children }: InviteProps) {
  const link = roomLink(room);
  const password = savedPassword();
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  // Computers can share too, but people there expect to paste the link themselves.
  const canShare = isTouchDevice() && 'share' in navigator;

  const invite = async () => {
    try {
      if (canShare) {
        // Without a `text`, because on iPhones Copy would then take that and drop the link.
        await navigator.share({ title: 'Snowbattle', url: link });
      } else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      }
    } catch {
      // They closed the share sheet, or the browser refuses. The link can still be copied by hand.
      field.current?.select();
    }
  };

  const action = canShare ? 'Share the link' : copied ? 'Copied' : 'Copy the link';
  return (
    <div className="room-menu">
      <p className="facts">
        <span role="img" aria-label={room.isPublic ? 'Public room' : 'Private room'}>
          <Icon name={room.isPublic ? 'globe' : 'lock'} />
        </span>
        <ModeIcon mode={mode} />
        {full ? 'Room full' : <Players count={online} />}
        {password && (
          <span className="with-icon">
            <span role="img" aria-label="Password">
              <Icon name="key" />
            </span>
            {password}
          </span>
        )}
      </p>
      <div className="row">
        <input
          ref={field}
          readOnly
          value={link}
          aria-label="Link to this room"
          onFocus={(event) => event.target.select()}
        />
        <button type="button" aria-label={action} title={action} onClick={() => void invite()}>
          <Icon name={canShare ? 'share' : copied ? 'check' : 'copy'} />
        </button>
      </div>
      <div className="row">
        {children}
        <ExitButton />
      </div>
    </div>
  );
}
