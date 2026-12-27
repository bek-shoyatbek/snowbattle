import { MAX_NAME_LENGTH, ROOM, cleanName, findMap, type Mode, type PublicRoom, type Room } from '@snowbattle/shared';
import { useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Icon, isIcon, type IconName } from './Icon';
import { isTouchDevice } from './game/touch';
import { logIn, openNewRoom, openRoom, roomLink, savedPassword } from './net/room';

const MODES: Record<Mode, { icon: IconName; name: string }> = {
  simple: { icon: 'snowball', name: 'Simple' },
  gun: { icon: 'bomb', name: 'Gun' },
};

/** Asks what to call the player. There are no accounts, so this is all there is to logging in. */
export function LogIn() {
  const [name, setName] = useState('');
  return (
    <form
      className="room-menu"
      onSubmit={(event) => {
        event.preventDefault();
        if (cleanName(name)) logIn(cleanName(name));
      }}
    >
      <div className="row">
        <NameField autoFocus value={name} onChange={(event) => setName(event.target.value)} />
        <button type="submit">
          <Icon name="join" />
          Log in
        </button>
      </div>
    </form>
  );
}

export function NameField(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      placeholder="Your name"
      aria-label="Your name"
      autoComplete="nickname"
      spellCheck={false}
      maxLength={MAX_NAME_LENGTH}
    />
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

/** Who gets into a new room. */
const ACCESS = {
  private: { icon: 'lock', name: 'Private' },
  password: { icon: 'key', name: 'Password' },
  public: { icon: 'globe', name: 'Public' },
} satisfies Record<string, { icon: IconName; name: string }>;

/** The button that makes a room, after asking what kind of room in a dialog. */
export function NewRoom() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mapId, setMapId] = useState<string>(ROOM.mapIds[0]);
  const [mode, setMode] = useState<Mode>('simple');
  const [access, setAccess] = useState<keyof typeof ACCESS>('private');
  const [password, setPassword] = useState('');
  return (
    <div className="room-menu">
      <button type="button" className="play" onClick={() => dialog.current!.showModal()}>
        <Icon name="plus" />
        New room
      </button>
      <dialog ref={dialog} aria-labelledby="new-room">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            openNewRoom(mapId, mode, access === 'public', access === 'password' ? password.trim() : '');
          }}
        >
          {/* Takes the focus first. iPhones would open the list of maps if that had it. */}
          <h2 id="new-room" tabIndex={-1}>
            New room
          </h2>
          <Choice
            label="Map"
            icon={isIcon(mapId) ? mapId : 'globe'}
            value={mapId}
            options={ROOM.mapIds}
            nameOf={(id) => findMap(id)!.name}
            onChange={setMapId}
          />
          <Choice
            label="Mode"
            icon={MODES[mode].icon}
            value={mode}
            options={ROOM.modes}
            nameOf={(id) => MODES[id].name}
            onChange={setMode}
          />
          <Choice
            label="Who can join"
            icon={ACCESS[access].icon}
            value={access}
            options={['private', 'password', 'public']}
            nameOf={(id) => ACCESS[id].name}
            onChange={setAccess}
          />
          {access === 'password' && (
            <PasswordField
              autoFocus
              required
              pattern=".*\S.*"
              placeholder="Password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          )}
          <button type="submit" className="play">
            <Icon name="play" />
            Create
          </button>
          <button type="button" className="light close" aria-label="Close" onClick={() => dialog.current!.close()}>
            <Icon name="close" />
          </button>
        </form>
      </dialog>
    </div>
  );
}

interface ChoiceProps<T extends string> {
  label: string;
  /** Stands for the picked option. */
  icon: IconName;
  value: T;
  options: readonly T[];
  nameOf(option: T): string;
  onChange(value: NoInfer<T>): void;
}

/** One button that shows what is picked and opens the browser's own list of options. */
function Choice<T extends string>({ label, icon, value, options, nameOf, onChange }: ChoiceProps<T>) {
  return (
    <div className="choice">
      <Icon name={icon} />
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {nameOf(option)}
          </option>
        ))}
      </select>
      <Icon name="down" />
    </div>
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

export function MapName({ id }: { id: string }) {
  return (
    <span className="with-icon">
      {isIcon(id) && <Icon name={id} />}
      {findMap(id)?.name ?? id}
    </span>
  );
}

/** An older server sends no mode, as a deploy puts the page online first. */
export function ModeIcon({ mode = 'simple' }: { mode?: Mode }) {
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
export function ExitButton() {
  return (
    <a className="button leave" href="/">
      <Icon name="leave" />
      Exit
    </a>
  );
}

/** For the creator. Asks first, because it sends everyone away. */
export function DeleteRoom({ onDelete }: { onDelete(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className="light"
        aria-label="Delete this room"
        title="Delete this room"
        onClick={() => dialog.current!.showModal()}
      >
        <Icon name="delete" />
      </button>
      <dialog ref={dialog} aria-labelledby="delete-room">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            dialog.current!.close();
            onDelete();
          }}
        >
          {/* Takes the focus first, so that Enter doesn't delete by accident. */}
          <h2 id="delete-room" tabIndex={-1}>
            Delete room?
          </h2>
          <button type="submit" className="play">
            <Icon name="delete" />
            Delete
          </button>
          <button type="button" className="light close" aria-label="Close" onClick={() => dialog.current!.close()}>
            <Icon name="close" />
          </button>
        </form>
      </dialog>
    </>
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
