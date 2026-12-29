/**
 * Trip emails: reminders to answer, news when something is settled, and a
 * heads-up before a trip. Off unless EMAIL_REMINDERS says who may get them:
 * one email address (to try them out) or "everyone".
 */
export interface ReminderConfig {
  apiKey: string;
  /** The sender, such as "Roam <reminders@roam.example>". */
  from: string;
  /** The app's address, for links. Emails have no request to take it from. */
  appUrl: string;
  /** Signs unsubscribe links. */
  secret: string;
  /** Null sends to everyone. */
  onlyTo: string | null;
}

/** Null when reminders are off or a setting is missing, so nothing is sent. */
export function reminderConfig(): ReminderConfig | null {
  const setting = (name: string) => process.env[name]?.trim() ?? "";
  const audience = setting("EMAIL_REMINDERS").toLowerCase();
  const apiKey = setting("RESEND_API_KEY");
  const from = setting("EMAIL_FROM");
  const appUrl = setting("APP_URL").replace(/\/+$/, "");
  const secret = setting("AUTH_SECRET");
  if (!apiKey || !from || !secret || !/^https?:\/\//.test(appUrl)) return null;
  if (audience === "everyone") return { apiKey, from, appUrl, secret, onlyTo: null };
  // Anything else that isn't an address ("off", a typo) sends nothing.
  if (!audience.includes("@")) return null;
  return { apiKey, from, appUrl, secret, onlyTo: audience };
}

/** Whether this person can get trip emails, so the account page offers the switch. */
export function remindersReach(email: string): boolean {
  const config = reminderConfig();
  if (!config) return false;
  return config.onlyTo === null || config.onlyTo === email.toLowerCase();
}
