import type { ReactNode } from "react";

/**
 * Renders plain text with a few simple rules (no HTML, so it's always safe):
 * blank line = new paragraph, "## " = heading, "- " = bullet point,
 * and web addresses become links.
 */
export function SimpleText({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, "\n").trim().split(/\n\s*\n/);
  return (
    <div className="space-y-4">
      {blocks.map((block, i) => {
        const lines = block.split("\n").map((l) => l.trimEnd());
        if (lines.every((l) => /^[-*] /.test(l.trim()))) {
          return (
            <ul key={i} className="list-disc space-y-1 pl-5">
              {lines.map((l, j) => (
                <li key={j}>{linkify(l.trim().slice(2))}</li>
              ))}
            </ul>
          );
        }
        if (lines.length === 1 && lines[0].startsWith("## ")) {
          return (
            <h2 key={i} className="pt-2 text-lg font-semibold text-neutral-900 dark:text-neutral-100">
              {lines[0].slice(3)}
            </h2>
          );
        }
        return <p key={i}>{linkify(lines.join(" "))}</p>;
      })}
    </div>
  );
}

function linkify(text: string): ReactNode[] {
  return text.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noreferrer" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
        {part.replace(/^https?:\/\//, "")}
      </a>
    ) : (
      part
    ),
  );
}
