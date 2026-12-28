import { useState } from "react";
import { Icon } from "../../ui/ui";

const canShare = (): boolean =>
  typeof navigator !== "undefined" && typeof navigator.share === "function";

// Opens the phone's share sheet, so an invite goes straight to a chat app.
// Nothing shows where the browser can't share.
export default function ShareButton({
  url,
  className,
}: {
  url: string;
  className: string;
}) {
  const [error, setError] = useState("");
  if (!canShare()) return null;

  const share = async () => {
    try {
      await navigator.share({
        title: "Infinite LoLdle Versus",
        text: "Join my Infinite LoLdle Versus lobby",
        url,
      });
      setError("");
    } catch (failure) {
      // Closing the sheet is an answer, not a failure.
      if (failure instanceof DOMException && failure.name === "AbortError") {
        return;
      }
      setError("Couldn't open the share menu. Copy the link instead.");
    }
  };

  return (
    <>
      <button type="button" className={className} onClick={() => void share()}>
        <Icon name="share" /> Share invite
      </button>
      {error && (
        <p className="vs-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
