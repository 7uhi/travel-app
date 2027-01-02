import { afterEach, expect, it, vi } from "vitest";

import { isPushService, pushPublicKey } from "./send";

afterEach(() => vi.unstubAllEnvs());

it("only sends to the browsers' own push services", () => {
  for (const good of [
    "https://fcm.googleapis.com/fcm/send/abc:def",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://web.push.apple.com/QGuQ",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
  ]) {
    expect(isPushService(good)).toBe(true);
  }
  for (const bad of [
    "",
    "not an address",
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com:8443/",
    "https://fcm.googleapis.com@10.0.0.1/",
    "https://fcm.googleapis.com.evil.example/",
    "https://evilpush.apple.com/",
    "https://169.254.169.254/latest/meta-data",
  ]) {
    expect(isPushService(bad)).toBe(false);
  }
});

it("keeps the same key for the same secret, and has none without its settings", () => {
  vi.stubEnv("AUTH_SECRET", "one");
  vi.stubEnv("APP_URL", "https://roam.example");
  const key = pushPublicKey();
  expect(Buffer.from(key!, "base64url")).toHaveLength(65);
  expect(pushPublicKey()).toBe(key);
  vi.stubEnv("AUTH_SECRET", "two");
  expect(pushPublicKey()).not.toBe(key);
  vi.stubEnv("APP_URL", "");
  expect(pushPublicKey()).toBeNull();
});
