export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

const SEND_TIMEOUT_MS = 10_000;

export const escapeHtml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/**
 * The page around every email: a white card with Roam's logo on top, and small
 * print under it. Both are HTML. The logo loads from `appUrl`, since mail apps
 * don't show SVG or images inside the HTML; without an address it's left out.
 */
export function emailPage(card: string, footer: string, appUrl: string): string {
  const logo = /^https?:\/\//.test(appUrl)
    ? `<img src="${escapeHtml(appUrl.replace(/\/+$/, ""))}/icons/icon-192.png" width="48" height="48" alt="Roam" style="display:block;margin:0 0 20px;border:0;border-radius:11px;color:#1769e0;font-size:18px;font-weight:700">`
    : "";
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
  </head>
  <body style="margin:0;padding:24px;background:#f1f2f6;color:#1c1f2b;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5">
    <div style="max-width:480px;margin:0 auto;padding:28px;border-radius:16px;background:#ffffff">
      ${logo}
      ${card}
    </div>
    <p style="max-width:480px;margin:16px auto 0;text-align:center;color:#505566;font-size:12px">
      ${footer}
    </p>
  </body>
</html>`;
}

/**
 * Sends one email through Resend. Throws when no answer came back, in which
 * case it may have gone out. RESEND_BASE_URL (Resend's own name for it) points
 * the browser tests at a stand-in.
 */
export async function sendEmail({
  apiKey,
  idempotencyKey,
  ...message
}: EmailContent & {
  apiKey: string;
  from: string;
  to: string[];
  headers?: Record<string, string>;
  idempotencyKey: string;
}): Promise<Response> {
  const base = process.env.RESEND_BASE_URL?.trim() || "https://api.resend.com";
  return fetch(`${base}/emails`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });
}
