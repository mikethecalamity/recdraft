"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { SimpleText } from "@/lib/simple-text";
import { saveAbout } from "./actions";

/** Edit the About page: plain text with a few formatting rules, with a preview. */
export function AboutEditor({ body, isDefault, defaultBody }: { body: string; isDefault: boolean; defaultBody: string }) {
  const [text, setText] = useState(body);
  const [preview, setPreview] = useState(false);
  return (
    <ActionForm action={saveAbout} className="space-y-3">
      <p className="text-sm text-neutral-500">
        Blank line = new paragraph · <code>## </code> at the start = heading · <code>- </code> = bullet point · web addresses become links.{" "}
        <a href="/about" target="_blank" className="text-emerald-700 hover:underline dark:text-emerald-400">
          View the page ↗
        </a>
      </p>
      <div className="flex gap-1 rounded-lg bg-neutral-100 p-1 text-sm sm:w-fit dark:bg-neutral-900">
        {(["Edit", "Preview"] as const).map((label) => (
          <button
            key={label}
            type="button"
            onClick={() => setPreview(label === "Preview")}
            className={`rounded-md px-3 py-1 ${preview === (label === "Preview") ? "bg-white shadow-sm dark:bg-neutral-800" : "text-neutral-500"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <textarea
        name="body"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={14}
        className={`w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 font-mono text-sm dark:border-neutral-700 dark:bg-neutral-900 ${preview ? "hidden" : ""}`}
      />
      {preview && (
        <div className="rounded-lg border border-neutral-200 p-4 text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
          <SimpleText text={text || defaultBody} />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!isDefault ? (
          <button
            type="button"
            onClick={() => confirm("Go back to the built-in About text? (Save to apply.)") && setText("")}
            className="text-sm text-neutral-500 hover:underline"
          >
            Reset to the built-in text
          </button>
        ) : (
          <span className="text-xs text-neutral-500">Showing the built-in text.</span>
        )}
        <SubmitButton>Save About page</SubmitButton>
      </div>
    </ActionForm>
  );
}
