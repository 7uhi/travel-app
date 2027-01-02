import { createHash, timingSafeEqual } from "node:crypto";

import { reminderConfig } from "@/lib/reminders/config";
import { sendPushReminders } from "@/lib/reminders/push";
import { sendReminders } from "@/lib/reminders/send";
import { reportError } from "@/lib/report-error";
import { deleteOldSignInCodes } from "@/lib/sign-in-code";

export const maxDuration = 120;

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Runs once a day (vercel.json). Vercel sends CRON_SECRET with each call. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const given = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    return new Response("Unauthorized", { status: 401 });
  }

  await deleteOldSignInCodes();

  try {
    const pushed = await sendPushReminders();
    console.log(JSON.stringify({ event: "trip_notifications", ...pushed }));
  } catch (error) {
    // The emails still go out.
    reportError("sendPushReminders", error);
  }

  const config = reminderConfig();
  if (!config) return Response.json({ off: true });
  const result = await sendReminders(config);
  console.log(JSON.stringify({ event: "trip_reminders", ...result }));
  return Response.json(result);
}
