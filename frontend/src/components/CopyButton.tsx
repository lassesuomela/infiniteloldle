import { useEffect, useState } from "react";
import { CopyToClipboard } from "react-copy-to-clipboard";

const COPIED_MS = 5000;

export default function CopyButton({
  text,
  label = "Copy",
  className,
}: {
  text: string;
  label?: string;
  className: string;
}) {
  const [copies, setCopies] = useState(0);

  useEffect(() => {
    if (copies === 0) return;

    const timeout = setTimeout(() => setCopies(0), COPIED_MS);
    return () => clearTimeout(timeout);
  }, [copies]);

  return (
    <>
      <CopyToClipboard text={text} onCopy={() => setCopies((n) => n + 1)}>
        <button type="button" className={className}>
          {copies > 0 ? "Copied!" : label}
        </button>
      </CopyToClipboard>
      {/* The button's own text changing isn't reliably read out. */}
      <output className="visually-hidden">
        {copies > 0 ? "Copied to the clipboard" : ""}
      </output>
    </>
  );
}
