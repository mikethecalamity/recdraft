"use client";

import { useState } from "react";
import { slugify } from "@/lib/draft/util";

const box = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base dark:border-neutral-700 dark:bg-neutral-900";

/**
 * Season name + URL. The URL follows the name (slugified) until you edit it
 * yourself, and the full draft board address is shown as you type.
 */
export function NameSlug({
  baseUrl,
  defaultName = "",
  defaultSlug,
  placeholder = "Spring 2027",
}: {
  /** e.g. http://localhost:3000/bvla */
  baseUrl: string;
  defaultName?: string;
  defaultSlug?: string;
  placeholder?: string;
}) {
  const [name, setName] = useState(defaultName);
  const [slug, setSlug] = useState(defaultSlug ?? slugify(defaultName));
  const [edited, setEdited] = useState(!!defaultSlug && defaultSlug !== slugify(defaultName));

  return (
    <>
      <label className="block space-y-1">
        <span className="block text-sm font-medium">Season name</span>
        <input
          name="name"
          value={name}
          required
          placeholder={placeholder}
          onChange={(e) => {
            setName(e.target.value);
            if (!edited) setSlug(slugify(e.target.value));
          }}
          className={box}
        />
      </label>
      <label className="block space-y-1">
        <span className="block text-sm font-medium">URL</span>
        <input
          name="slug"
          value={slug}
          required
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          onChange={(e) => {
            setSlug(e.target.value.toLowerCase());
            setEdited(true);
          }}
          className={`${box} font-mono`}
        />
        <span className="block break-all text-xs text-neutral-500">
          Draft board address: {baseUrl}/{slug || "…"}
        </span>
      </label>
    </>
  );
}
