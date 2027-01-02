import { afterEach, describe, expect, it, vi } from "vitest";

import { reminderConfig, remindersReach } from "./config";
import { renderEmail } from "./email";
import type { EmailItem } from "./plan";

const item = (over: Partial<EmailItem> = {}): EmailItem => ({
  tripId: "t1",
  tripTitle: "Lisbon",
  kind: "upcoming",
  key: "k",
  headline: "Lisbon starts Sat, Jun 1",
  body: "Take a last look.",
  action: "See the plan",
  path: "/trips/t1",
  ...over,
});
const render = (items: EmailItem[], name: string | null = "Maya Lee") =>
  renderEmail({
    name,
    items,
    appUrl: "https://roam.example",
    unsubscribeUrl: "https://roam.example/unsubscribe?user=u&token=t",
  });

describe("renderEmail", () => {
  it("greets by first name and links to the trip and to unsubscribing", () => {
    const email = render([item()]);
    expect(email.subject).toBe("Lisbon starts Sat, Jun 1");
    expect(email.text).toContain("Hi Maya,");
    expect(email.text).toContain("https://roam.example/trips/t1");
    expect(email.text).toContain("https://roam.example/unsubscribe?user=u&token=t");
    expect(email.html).toContain('href="https://roam.example/unsubscribe?user=u&amp;token=t"');
    expect(render([item()], null).text).toMatch(/^Hi,/);
  });

  it("shows the logo from the app's address", () => {
    expect(render([item()]).html).toContain(
      '<img src="https://roam.example/icons/icon-192.png" width="48" height="48" alt="Roam"',
    );
  });

  it("escapes what people typed and keeps it out of the mail headers", () => {
    const email = render([item({ headline: 'X <img src="y">\r\nBcc: a@b.c' })]);
    expect(email.html).not.toContain('<img src="y"');
    expect(email.html).toContain("X &lt;img");
    expect(email.subject).toBe('X <img src="y"> Bcc: a@b.c');
  });

  it("sums up several items in the subject", () => {
    expect(render([item(), item({ key: "2" })]).subject).toBe("News about Lisbon");
    expect(render([item(), item({ tripId: "t2" })]).subject).toBe("News about your trips");
  });
});

describe("reminderConfig", () => {
  afterEach(() => vi.unstubAllEnvs());
  const set = (audience: string, over: Record<string, string> = {}) => {
    const env = {
      EMAIL_REMINDERS: audience,
      RESEND_API_KEY: "k",
      EMAIL_FROM: "Roam <a@b.c>",
      APP_URL: "https://roam.example/",
      AUTH_SECRET: "s",
      ...over,
    };
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  };

  it("is off unless it names an address or everyone, with every setting there", () => {
    for (const audience of ["", "off", "1", "true"]) {
      set(audience);
      expect(reminderConfig()).toBeNull();
    }
    set("everyone", { APP_URL: "roam.example" });
    expect(reminderConfig()).toBeNull();
    set("everyone", { RESEND_API_KEY: "" });
    expect(reminderConfig()).toBeNull();
    set("everyone");
    expect(reminderConfig()).toMatchObject({ onlyTo: null, appUrl: "https://roam.example" });
  });

  it("reaches only the one address while trying it out", () => {
    set("Me@Example.test");
    expect(remindersReach("me@example.test")).toBe(true);
    expect(remindersReach("friend@example.test")).toBe(false);
  });
});
