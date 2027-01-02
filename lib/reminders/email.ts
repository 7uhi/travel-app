import { emailPage, escapeHtml, type EmailContent } from "@/lib/email";
import type { EmailItem } from "@/lib/reminders/plan";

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
      <a href="${escapeHtml(appUrl + item.path)}" style="display:inline-block;padding:10px 20px;border-radius:999px;background:#1c1f2b;color:#ffffff;font-weight:600;text-decoration:none">${escapeHtml(item.action)}</a>`,
    )
    .join("");
  const html = emailPage(
    `<p style="margin:0">${escapeHtml(greeting)}</p>${sections}`,
    `${escapeHtml(why)}<br>
      <a href="${escapeHtml(unsubscribeUrl)}" style="color:#505566">Stop these emails</a> &middot;
      <a href="${escapeHtml(appUrl)}/privacy" style="color:#505566">Privacy</a>`,
    appUrl,
  );

  return { subject: subjectFor(items), html, text };
}
