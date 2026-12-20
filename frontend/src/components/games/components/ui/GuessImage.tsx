import { useAppSelector } from "../../../../store/hooks";

export type GuessImageProps = {
  id: string;
  src: string;
  alt: string;
  guessCount: number;
  isSolved: boolean;
  // A CSS length that replaces the blur derived from the guess count.
  blurLength?: string;
};

export default function GuessImage({
  id,
  src,
  alt,
  guessCount,
  isSolved,
  blurLength,
}: GuessImageProps) {
  const isMonochrome = useAppSelector(
    (state) => state.monochromeReducer.isMonochrome,
  );
  const randomRotate = useAppSelector(
    (state) => state.randomRotateReducer.randomRotate,
  );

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
