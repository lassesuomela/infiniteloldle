import { Tooltip } from "react-tooltip";
import {
  MAX_PLAYERS,
  type VersusMode,
  type VersusSettings,
} from "../../../../types/versus";
import {
  BLUR_NAMES,
  limitLabel,
  MODE_NAMES,
  SCORING_NAMES,
  SCORING_TEXTS,
} from "../../logic/messages";

const MODES: VersusMode[] = [
  "champion",
  "splash",
  "ability",
  "item",
  "oldItem",
];
const TIME_LIMITS = [null, 30, 60, 90, 120, 180] as const;
const BLURS = [
  {
    value: "smooth",
    tip: "The picture starts out blurred and sharpens smoothly over time.",
  },
  {
    value: "blocky",
    tip: "Blocky turns the picture into pixels that sharpen over time.",
  },
] as const;
const TIP_ID = "vs-setting-tip";
const OFF_TEXT =
  "Off still ends a round after 10 minutes, and can't be used with speed scoring.";
const MODIFIERS = [
  {
    key: "monochrome",
    label: "Monochrome",
    summary: "Monochrome",
    text: "Pictures lose their colour.",
  },
  {
    key: "flipped",
    label: "Flipped",
    summary: "Flipped",
    text: "Pictures are upside down.",
  },
  {
    key: "simpleResource",
    label: "Simplify resource",
    summary: "Simplified resource",
    text: "Champion guesses only say Mana or Manaless.",
  },
] as const;
const SCORINGS = ["first", "speed"] as const;

export function SettingsSummary({ settings }: { settings: VersusSettings }) {
  const modifiers = [
    ...MODIFIERS.filter(({ key }) => settings[key]).map(
      ({ summary, text }) => ({ name: summary, text }),
    ),
    ...(settings.blur === "blocky"
      ? [{ name: "Blocky blur", text: BLURS[1].tip }]
      : []),
  ];
  return (
    <div className="vs-summary">
      <dl className="vs-summary__stats">
        <div>
          <dt>Max players</dt>
          <dd>{settings.maxPlayers}</dd>
        </div>
        <div>
          <dt>Rounds</dt>
          <dd>{settings.rounds}</dd>
        </div>
        <div>
          <dt>Time limit</dt>
          <dd>{limitLabel(settings.timeLimitSec)}</dd>
        </div>
      </dl>

      <section>
        <h3>Game modes</h3>
        <ul className="vs-summary__chips">
          {MODES.filter((mode) => settings.modes.includes(mode)).map((mode) => (
            <li key={mode}>{MODE_NAMES[mode]}</li>
          ))}
        </ul>
      </section>

      <section>
        <h3>Scoring</h3>
        <p>
          <strong>{SCORING_NAMES[settings.scoring]}</strong>
          <small>{SCORING_TEXTS[settings.scoring]}</small>
        </p>
      </section>

      {modifiers.length > 0 && (
        <section>
          <h3>Modifiers</h3>
          <ul className="vs-summary__mods">
            {modifiers.map(({ name, text }) => (
              <li key={name}>
                <strong>{name}</strong>
                <small>{text}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Stepper({
  label,
  name,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  name: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="vs-setting vs-setting--row">
      <span>{label}</span>
      <div className="vs-stepper">
        <button
          type="button"
          aria-label={`Fewer ${name}`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
        <span aria-live="polite">{value}</span>
        <button
          type="button"
          aria-label={`More ${name}`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
        >
          +
        </button>
      </div>
    </div>
  );
}

export function SettingsForm({
  settings,
  playerCount,
  onChange,
}: {
  settings: VersusSettings;
  playerCount: number;
  onChange: (change: Partial<VersusSettings>) => void;
}) {
  const toggle = (mode: VersusMode) => {
    onChange({
      modes: MODES.filter(
        (other) => settings.modes.includes(other) !== (other === mode),
      ),
    });
  };

  return (
    <>
      <Tooltip id={TIP_ID} className="vs-tooltip" />
      <Stepper
        label="Max players"
        name="max players"
        value={settings.maxPlayers}
        min={Math.max(2, playerCount)}
        max={MAX_PLAYERS}
        onChange={(maxPlayers) => onChange({ maxPlayers })}
      />
      <Stepper
        label="Rounds"
        name="rounds"
        value={settings.rounds}
        min={1}
        max={10}
        onChange={(rounds) => onChange({ rounds })}
      />

      <div className="vs-setting">
        <span>Game modes</span>
        <div className="vs-chips">
          {MODES.map((mode) => {
            const isOn = settings.modes.includes(mode);
            return (
              <button
                key={mode}
                type="button"
                className="vs-toggle"
                aria-pressed={isOn}
                disabled={isOn && settings.modes.length === 1}
                onClick={() => toggle(mode)}
              >
                {MODE_NAMES[mode]}
              </button>
            );
          })}
        </div>
        <small>Pick at least one.</small>
      </div>

      <div className="vs-setting">
        <span>Round time limit</span>
        <div className="vs-segmented">
          {TIME_LIMITS.map((limit) => (
            <button
              key={limitLabel(limit)}
              type="button"
              aria-pressed={settings.timeLimitSec === limit}
              // Speed points are measured against the limit.
              disabled={limit === null && settings.scoring === "speed"}
              onClick={() => onChange({ timeLimitSec: limit })}
            >
              {limitLabel(limit)}
            </button>
          ))}
        </div>
        {settings.timeLimitSec === null && <small>{OFF_TEXT}</small>}
      </div>

      <div className="vs-setting">
        <span>Modifiers</span>
        <div className="vs-chips">
          {MODIFIERS.map(({ key, label, text }) => (
            <button
              key={key}
              type="button"
              className="vs-toggle"
              aria-pressed={settings[key]}
              data-tooltip-id={TIP_ID}
              data-tooltip-content={text}
              onClick={() => onChange({ [key]: !settings[key] })}
            >
              {label}
            </button>
          ))}
        </div>
        {MODIFIERS.some(({ key }) => settings[key]) && (
          <small>
            {MODIFIERS.filter(({ key }) => settings[key])
              .map(({ text }) => text)
              .join(" ")}{" "}
            They apply to everyone.
          </small>
        )}
      </div>

      <div className="vs-setting">
        <span>Blur style</span>
        <div className="vs-segmented">
          {BLURS.map(({ value, tip }) => (
            <button
              key={value}
              type="button"
              aria-pressed={settings.blur === value}
              data-tooltip-id={TIP_ID}
              data-tooltip-content={tip}
              onClick={() => onChange({ blur: value })}
            >
              {BLUR_NAMES[value]}
            </button>
          ))}
        </div>
        {settings.blur === "blocky" && <small>{BLURS[1].tip}</small>}
      </div>

      <fieldset className="vs-setting">
        <legend>Scoring</legend>
        {SCORINGS.map((value) => (
          <label key={value} className="vs-option" htmlFor={`vs-${value}`}>
            <input
              id={`vs-${value}`}
              type="radio"
              name="scoring"
              checked={settings.scoring === value}
              disabled={value === "speed" && settings.timeLimitSec === null}
              onChange={() => onChange({ scoring: value })}
            />
            <span>
              {SCORING_NAMES[value]}
              <small>{SCORING_TEXTS[value]}</small>
            </span>
          </label>
        ))}
      </fieldset>
    </>
  );
}
