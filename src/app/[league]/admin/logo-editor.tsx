"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PHOTO_BUCKET, photoUrl } from "@/lib/photos";
import { resizeLogo } from "@/lib/resize-image";
import { usePasteImages } from "@/lib/use-paste-images";
import { createClient } from "@/lib/supabase/client";
import { createLogoUpload, setLeagueLogo } from "./actions";

/** League logo: upload, replace or remove. Shown on Your leagues and behind the draft board. */
export function LogoEditor({ slug, logoPath }: { slug: string; logoPath: string | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const url = photoUrl(logoPath);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const blob = await resizeLogo(file);
      const ticket = await createLogoUpload(slug);
      if ("error" in ticket) throw new Error(ticket.error);
      const { error: uploadError } = await createClient()
        .storage.from(PHOTO_BUCKET)
        .uploadToSignedUrl(ticket.path, ticket.token, blob, { contentType: "image/png" });
      if (uploadError) throw new Error("Upload failed.");
      const saved = await setLeagueLogo(slug, ticket.path);
      if (saved.error) throw new Error(saved.error);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    }
    setBusy(false);
  }

  usePasteImages((files) => upload(files[0]), !busy);

  async function remove() {
    if (!confirm("Remove the league logo?")) return;
    setBusy(true);
    const r = await setLeagueLogo(slug, null);
    setBusy(false);
    if (r.error) setError(r.error);
    else router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- storage URL
          <img src={url} alt="League logo" className="h-full w-full object-contain p-1" />
        ) : (
          <span className="text-xs text-neutral-400">No logo</span>
        )}
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <label
            className={`cursor-pointer rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 ${busy ? "pointer-events-none opacity-50" : ""}`}
          >
            {busy ? "Saving…" : url ? "Replace logo" : "Upload logo"}
            <input
              type="file"
              accept="image/*,.heic,.heif"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) upload(f);
              }}
            />
          </label>
          {url && !busy && (
            <button type="button" onClick={remove} className="rounded-lg px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950">
              Remove
            </button>
          )}
        </div>
        <p className="text-xs text-neutral-500">Shown next to the league name and faintly behind its draft boards. A PNG with a clear background looks best. You can also paste a copied image (Ctrl+V).</p>
        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </div>
  );
}
