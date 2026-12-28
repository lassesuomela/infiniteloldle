import type { VersusMode, VersusSettings } from "../../../../types/versus";
import {
  BLUR_NAMES,
  limitLabel,
  MODE_NAMES,
  roundCount,
  SCORING_NAMES,
} from "../../logic/messages";

const MODES: VersusMode[] = [
  "champion",
  "splash",
  "ability",
  "item",
  "oldItem",
];
const TIME_LIMITS = [null, 30, 60, 90, 120, 180] as const;
const BLURS = ["smooth", "blocky"] as const;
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
const SCORINGS = [
  {
    value: "first",
    label: SCORING_NAMES.first,
    text: "1 point to the first solver. The round ends on that guess.",
  },
  {
    value: "speed",
    label: SCORING_NAMES.speed,
    text: "Everyone who solves within the time limit scores. Faster solves earn more.",
  },
] as const;

const modifierLine = (settings: VersusSettings): string =>
  [
    ...MODIFIERS.filter(({ key }) => settings[key]).map(
      ({ summary }) => summary,
    ),
    ...(settings.blur === "blocky" ? ["Blocky blur"] : []),
  ].join(" · ");

export function SettingsSummary({ settings }: { settings: VersusSettings }) {
  return (
    <div className="vs-muted">
      <p>
        {`${settings.maxPlayers} players · ${roundCount(settings.rounds)} · ${limitLabel(settings.timeLimitSec)}`}
      </p>
      <p>
        {MODES.filter((mode) => settings.modes.includes(mode))
          .map((mode) => MODE_NAMES[mode])
          .join(", ")}
      </p>
      <p>{SCORING_NAMES[settings.scoring]}</p>
      {modifierLine(settings) && <p>{modifierLine(settings)}</p>}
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
      <Stepper
        label="Max players"
        name="max players"
        value={settings.maxPlayers}
        min={Math.max(2, playerCount)}
        max={8}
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
      </div>

      <div className="vs-setting">
        <span>Modifiers</span>
        <div className="vs-chips">
          {MODIFIERS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className="vs-toggle"
              aria-pressed={settings[key]}
              onClick={() => onChange({ [key]: !settings[key] })}
            >
              {label}
            </button>
          ))}
        </div>
        <small>
          {MODIFIERS.map(({ text }) => text).join(" ")} They apply to everyone.
        </small>
      </div>

      <div className="vs-setting">
        <span>Blur style</span>
        <div className="vs-segmented">
          {BLURS.map((blur) => (
            <button
              key={blur}
              type="button"
              aria-pressed={settings.blur === blur}
              onClick={() => onChange({ blur })}
            >
              {BLUR_NAMES[blur]}
            </button>
          ))}
        </div>
        <small>
          Blocky turns the picture into pixels that sharpen over time.
        </small>
      </div>

      <fieldset className="vs-setting">
        <legend>Scoring</legend>
        {SCORINGS.map(({ value, label, text }) => (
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
              {label}
              <small>{text}</small>
            </span>
          </label>
        ))}
      </fieldset>
    </>
  );
}
