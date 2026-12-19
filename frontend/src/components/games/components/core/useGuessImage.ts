import { useEffect, useState } from "react";

/** `fetchImage` must be referentially stable. It is called again when `round` changes. */
export function useGuessImage(
  fetchImage: () => Promise<string | null>,
  round: number,
): string {
  const [src, setSrc] = useState("");

  useEffect(() => {
    let isStale = false;
    fetchImage()
      .then((image) => {
        if (!isStale && image !== null) {
          setSrc(image);
        }
      })
      .catch((error: unknown) => {
        console.log(error);
      });
    return () => {
      isStale = true;
    };
  }, [fetchImage, round]);

  return src;
}
