import type { EmailItem } from "@/lib/reminders/plan";

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** Trip titles are typed by people; a line break must not reach a mail header. */
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

function subjectFor(items: EmailItem[]): string {
  if (items.length === 1) return oneLine(items[0].headline);
  const oneTrip = items.every((item) => item.tripId === items[0].tripId);
  return oneTrip ? oneLine(`News about ${items[0].tripTitle}`) : "News about your trips";
}

/** One email holding everything there is to say to someone today. */
export function renderEmail({
  name,
  items,
  appUrl,
  unsubscribeUrl,
}: {
  name: string | null;
  items: EmailItem[];
  appUrl: string;
  unsubscribeUrl: string;
}): EmailContent {
  const firstName = name?.trim().split(/\s+/)[0];
  const greeting = firstName ? `Hi ${firstName},` : "Hi,";
  const why = "You're getting this because you're on a trip in Roam.";

  const text = [
    greeting,
    ...items.map(
      (item) =>
        `${oneLine(item.headline)}\n${item.body}\n${item.action}: ${appUrl}${item.path}`,
    ),
    `${why}\nStop these emails: ${unsubscribeUrl}`,
  ].join("\n\n");

  const sections = items
    .map(
      (item) => `
      <h2 style="margin:28px 0 6px;font-size:18px;line-height:1.35">${escapeHtml(oneLine(item.headline))}</h2>
      <p style="margin:0 0 14px">${escapeHtml(item.body)}</p>
      <a href="${escapeHtml(appUrl + item.path)}" style="display:inline-block;padding:10px 20px;border-radius:999px;background:#0f5d45;color:#ffffff;font-weight:600;text-decoration:none">${escapeHtml(item.action)}</a>`,
    )
    .join("");
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
  </head>
  <body style="margin:0;padding:24px;background:#f5f3ee;color:#1c1917;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5">
    <div style="max-width:480px;margin:0 auto;padding:28px;border-radius:16px;background:#ffffff">
      <p style="margin:0">${escapeHtml(greeting)}</p>${sections}
    </div>
    <p style="max-width:480px;margin:16px auto 0;text-align:center;color:#57534e;font-size:12px">
      ${escapeHtml(why)}<br>
      <a href="${escapeHtml(unsubscribeUrl)}" style="color:#57534e">Stop these emails</a> &middot;
      <a href="${escapeHtml(appUrl)}/privacy" style="color:#57534e">Privacy</a>
    </p>
  </body>
</html>`;

  return { subject: subjectFor(items), html, text };
}
