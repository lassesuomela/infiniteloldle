import type { ReactNode } from "react";

export default function Notice({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="vs-notice">
      <h2>{title}</h2>
      <p className="vs-muted">{text}</p>
      <div className="vs-inline">{children}</div>
    </div>
  );
}
