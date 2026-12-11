"use client";

import type { ComponentProps } from "react";
import { MockDraftEditor } from "@/components/mock-draft-editor";
import { saveGuestMock } from "./actions";

/** The league's mock draft, made by whoever has the guest link. */
export function GuestMock({ token, ...props }: { token: string } & Omit<ComponentProps<typeof MockDraftEditor>, "onSave" | "onDelete">) {
  return <MockDraftEditor {...props} onSave={(m) => saveGuestMock(token, m.order, m.picks)} />;
}
