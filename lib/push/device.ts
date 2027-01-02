import { registerWorker } from "@/lib/worker";

/*
 * Notifications on this device, as the browser sees them. actions/notifications.ts
 * keeps the server's side.
 */

/**
 * - "install": an iPhone or iPad only allows them once Roam is on the Home Screen.
 * - "blocked": the person, or their browser, said no; only its settings can undo that.
 */
export type PushSupport = "ready" | "install" | "blocked" | "none";

export function pushSupport(): PushSupport {
  const supported =
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) {
    // An iPad says it's a Mac, but no Mac has a touch screen.
    const apple =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
    const installed = window.matchMedia("(display-mode: standalone)").matches;
    return apple && !installed ? "install" : "none";
  }
  return Notification.permission === "denied" ? "blocked" : "ready";
}

/** This device's sign-up for notifications, or null while they're off here. */
export async function currentDevice(publicKey: string): Promise<PushSubscriptionJSON | null> {
  if (pushSupport() !== "ready" || Notification.permission !== "granted") return null;
  const found = await subscription();
  // Roam's key has changed since, so messages can't reach it anymore.
  if (!found || keyOf(found) !== publicKey) return null;
  return found.toJSON();
}

/**
 * Asks for permission and signs this device up. Null when the person said no.
 * Call it straight from a click: browsers ignore the question otherwise.
 */
export async function signUpDevice(publicKey: string): Promise<PushSubscriptionJSON | null> {
  if ((await Notification.requestPermission()) !== "granted") return null;
  await registerWorker();
  const { pushManager } = await navigator.serviceWorker.ready;
  const old = await pushManager.getSubscription();
  if (old && keyOf(old) !== publicKey) await old.unsubscribe();
  const added = await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  });
  return added.toJSON();
}

/** Stops notifications on this device. Its push service then tells our server it's gone. */
export async function forgetNotifications(): Promise<void> {
  await (await subscription())?.unsubscribe();
}

async function subscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker?.getRegistration();
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

/** The key a subscription was made with, as the server writes it. */
function keyOf({ options }: PushSubscription): string {
  const bytes = new Uint8Array(options.applicationServerKey ?? new ArrayBuffer());
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
