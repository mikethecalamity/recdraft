"use client";

import { useState } from "react";
import { AddButton } from "@/components/autosave";
import { ActionForm, SubmitButton } from "@/components/form";
import { Card, Field, Input } from "@/components/ui";
import Link from "next/link";
import { SMS_CONSENT_TEXT } from "@/lib/sms-consent";
import { createLeague } from "./actions";

/** "Create new league" button that reveals the form. */
export function CreateLeague() {
  const [open, setOpen] = useState(false);

  if (!open) return <AddButton onClick={() => setOpen(true)}>Create new league</AddButton>;

  return (
    <Card title="Create new league">
      <ActionForm action={createLeague}>
        <Field label="League name">
          <Input name="name" placeholder="Tuesday Night Volleyball" required autoFocus />
        </Field>
        <Field label="URL" hint="Short and unique, e.g. tnv. Draft boards will live at /tnv/2027-spring">
          <Input name="slug" placeholder="tnv" pattern="[a-z0-9]+(-[a-z0-9]+)*" />
        </Field>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="sms_consent" required className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600" />
          <span>
            {SMS_CONSENT_TEXT}{" "}
            <Link href="/sms" target="_blank" className="text-emerald-700 hover:underline dark:text-emerald-400">
              How texts work
            </Link>
          </span>
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-lg px-4 py-2 text-sm text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            Cancel
          </button>
          <SubmitButton>Create league</SubmitButton>
        </div>
      </ActionForm>
    </Card>
  );
}
