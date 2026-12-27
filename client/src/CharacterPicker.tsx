import { LOOKS, cleanName, randomCharacter, type Character } from '@snowbattle/shared';
import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';
import { NameField } from './RoomMenu';
import { startPreview, type CharacterPreview } from './game/character-preview';

const HATS: Record<(typeof LOOKS.hat)[number], { icon: IconName; name: string }> = {
  bobble: { icon: 'bobble', name: 'Bobble hat' },
  ears: { icon: 'ears', name: 'Bear ears' },
  flaps: { icon: 'flaps', name: 'Hat with ear flaps' },
  crown: { icon: 'crown', name: 'Crown' },
};

interface Props {
  character: Character;
  /** Coats that others in the room wear. */
  takenCoats: number[];
  /** Can be changed here too when given. */
  name?: string;
  onDone(character: Character, name?: string): void;
}

/** Shows the player's character and lets them change it. */
export function CharacterPicker({ character: before, takenCoats, name: nameBefore, onDone }: Props) {
  const [character, setCharacter] = useState(before);
  const [name, setName] = useState(nameBefore);
  const container = useRef<HTMLDivElement>(null);
  const preview = useRef<CharacterPreview>(undefined);

  useEffect(() => {
    preview.current = startPreview(container.current!);
    return () => preview.current!.stop();
  }, []);
  useEffect(() => preview.current!.show(character), [character]);

  const pick = (change: Partial<Character>) => setCharacter({ ...character, ...change });
  return (
    <form
      className="room-menu character"
      onSubmit={(event) => {
        event.preventDefault();
        onDone(character, name && cleanName(name));
      }}
    >
      <div className="preview" ref={container} role="img" aria-label="Your character" />
      <div className="looks">
        {name !== undefined && (
          <div className="row">
            <NameField value={name} onChange={(event) => setName(event.target.value)} />
          </div>
        )}
        <Colors label="Coat" icon="coat" colors={LOOKS.coat} picked={character.coat} taken={takenCoats} onPick={(coat) => pick({ coat })} />
        <Colors label="Hat and scarf" icon="scarf" colors={LOOKS.hatColor} picked={character.hatColor} onPick={(hatColor) => pick({ hatColor })} />
        <Colors label="Skin" icon="face" colors={LOOKS.skin} picked={character.skin} onPick={(skin) => pick({ skin })} />
        <div className="row" role="radiogroup" aria-label="Hat">
          {LOOKS.hat.map((id, index) => (
            <label className="button" key={id}>
              <input
                type="radio"
                name="hat"
                aria-label={HATS[id].name}
                checked={character.hat === index}
                onChange={() => pick({ hat: index })}
              />
              <Icon name={HATS[id].icon} />
            </label>
          ))}
        </div>
        <div className="row">
          <button type="button" className="light" onClick={() => setCharacter(randomCharacter(takenCoats))}>
            <Icon name="dice" />
            Surprise me
          </button>
          <button type="submit">
            <Icon name="check" />
            Done
          </button>
        </div>
      </div>
    </form>
  );
}

interface ColorsProps {
  label: string;
  icon: IconName;
  colors: readonly string[];
  picked: number;
  taken?: number[];
  onPick(index: number): void;
}

function Colors({ label, icon, colors, picked, taken = [], onPick }: ColorsProps) {
  return (
    <div className="colors" role="radiogroup" aria-label={label}>
      <Icon name={icon} />
      {colors.map((color, index) => (
        <label key={color} style={{ background: color }}>
          <input
            type="radio"
            name={label}
            aria-label={`${label} ${index + 1}`}
            checked={picked === index}
            disabled={taken.includes(index)}
            onChange={() => onPick(index)}
          />
        </label>
      ))}
    </div>
  );
}
