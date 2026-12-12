"use server";

import { refresh } from "next/cache";
import { requireSiteAdmin } from "@/lib/site-admin";
import { recheckTexting, type TextingStatus } from "@/lib/sms";

/** Site admins: check Twilio again now; texting turns on if it can connect and the campaign is approved. */
export async function testTextingConnection(): Promise<TextingStatus> {
  await requireSiteAdmin();
  const status = await recheckTexting();
  refresh();
  return status;
}
