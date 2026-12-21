import { useAppSelector } from "../../../../store/hooks";

export type GuessImageProps = {
  id: string;
  src: string;
  alt: string;
  guessCount: number;
  isSolved: boolean;
  // A CSS length that replaces the blur derived from the guess count.
  blurLength?: string;
  // Versus rooms decide how a picture looks for everyone, on the server.
  ignoreOwnSettings?: boolean;
};

export default function GuessImage({
  id,
  src,
  alt,
  guessCount,
  isSolved,
  blurLength,
  ignoreOwnSettings = false,
}: GuessImageProps) {
  const ownMonochrome = useAppSelector(
    (state) => state.monochromeReducer.isMonochrome,
  );
  const ownRotate = useAppSelector(
    (state) => state.randomRotateReducer.randomRotate,
  );
  const isMonochrome = ownMonochrome && !ignoreOwnSettings;
  const randomRotate = ownRotate && !ignoreOwnSettings;

  const blur = `blur(${blurLength ?? `${(0.6 ** guessCount).toFixed(3)}em`})`;
  const filter = isMonochrome ? `${blur} grayscale(1)` : blur;

  return (
    <img
      id={id}
      src={src || undefined}
      alt={alt}
      className="rounded p-4"
      draggable="false"
      style={{
        filter: isSolved ? "" : filter,
        transform: randomRotate ? "rotate(180deg)" : "",
      }}
    />
  );
}
