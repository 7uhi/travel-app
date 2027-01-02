import { createECDH, hkdfSync } from "node:crypto";

import { generateRequestDetails } from "web-push";

import { reportError } from "@/lib/report-error";

/*
 * Notifications on a phone or computer, through the Web Push standard: the
 * browser's maker runs the service that delivers them, and only the device can
 * read what they say.
 */

const SEND_TIMEOUT_MS = 10_000;
/** A device that's off for longer than this misses the notification. */
const KEEP_SECONDS = 86_400;

/** What public/sw.js shows. */
export interface PushMessage {
  title: string;
  body: string;
  /** The page it opens. */
  path: string;
  /** A later message with the same tag takes this one's place. */
  tag: string;
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * The key pair that proves to push services that a message is from Roam. It's
 * made from AUTH_SECRET, so there is no second secret to set up. A new
 * AUTH_SECRET means a new key, and devices have to turn notifications on again.
 * Null without the settings it needs, which turns notifications off.
 */
function pushIdentity(): { subject: string; publicKey: string; privateKey: string } | null {
  const secret = process.env.AUTH_SECRET?.trim();
  const appUrl = process.env.APP_URL?.trim();
  if (!secret || !appUrl) return null;
  const key = createECDH("prime256v1");
  key.setPrivateKey(Buffer.from(hkdfSync("sha256", secret, "", "roam web push key", 32)));
  return {
    // Who to contact about the messages. Push services insist on https.
    subject: appUrl.replace(/^http:/, "https:"),
    publicKey: key.getPublicKey("base64url"),
    privateKey: key.getPrivateKey("base64url"),
  };
}

/** What a browser needs to sign up for Roam's notifications, or null while they're off. */
export function pushPublicKey(): string | null {
  return pushIdentity()?.publicKey ?? null;
}

const PUSH_SERVICES = [
  // Chrome, Edge on Android, Samsung Internet, and others; Firefox; Apple; Edge.
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  ".push.apple.com",
  ".notify.windows.com",
];

/** The address comes from the browser, so it must not send our server anywhere else. */
export function isPushService(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname, port, username } = new URL(endpoint);
  return (
    protocol === "https:" &&
    port === "" &&
    username === "" &&
    PUSH_SERVICES.some((host) =>
      host.startsWith(".") ? hostname.endsWith(host) : hostname === host,
    )
  );
}

/**
 * Sends one message to one device. "gone" means the device no longer wants
 * any. PUSH_STAND_IN_URL points the browser tests at a stand-in.
 */
export async function sendPush(
  target: PushTarget,
  message: PushMessage,
  { urgent }: { urgent: boolean },
): Promise<"sent" | "gone" | "failed"> {
  const vapidDetails = pushIdentity();
  if (!vapidDetails) return "failed";
  try {
    const { headers, body } = generateRequestDetails(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(message),
      { vapidDetails, TTL: KEEP_SECONDS, urgency: urgent ? "high" : "normal" },
    );
    const standIn = process.env.PUSH_STAND_IN_URL?.trim();
    const response = await fetch(
      standIn ? `${standIn}/push?to=${encodeURIComponent(target.endpoint)}` : target.endpoint,
      {
        method: "POST",
        headers: Object.entries(headers).map(([name, value]) => [name, String(value)]),
        body: new Uint8Array(body),
        redirect: "manual",
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      },
    );
    if (response.ok) return "sent";
    if (response.status === 404 || response.status === 410) return "gone";
    // Not the address, which is enough to send to the device.
    throw new Error(`${new URL(target.endpoint).hostname} answered ${response.status}`);
  } catch (error) {
    reportError("sendPush", error);
    return "failed";
  }
}
