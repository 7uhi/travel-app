import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deleteMyAccount, saveMyName } from "@/actions/account";
import { prisma } from "@/lib/prisma";
import {
  deleteOldSignInCodes,
  MAX_SIGN_IN_EMAILS_DAILY,
  normalizeEmail,
  pendingSignInEmail,
  redeemSignInCode,
  sendSignInCode,
} from "@/lib/sign-in-code";

import { seedUser } from "./factories";
import { actAs, outcomeOf } from "./helpers";

vi.mock("@/auth", async () => {
  const { Redirect } = await import("./helpers");
  return {
    signOut: vi.fn(async ({ redirectTo }: { redirectTo: string }) => {
      throw new Redirect(redirectTo);
    }),
  };
});

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "key");
  vi.stubEnv("EMAIL_FROM", "Roam <hi@example.test>");
  vi.stubEnv("AUTH_SECRET", "secret");
  fetchMock.mockReset().mockImplementation(async () => Response.json({ id: "1" }));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Asks for a code and reads it out of the email. */
async function ask(email: string, ip: string | null = null) {
  const sent = await sendSignInCode(email, ip);
  if ("error" in sent) throw new Error(sent.error);
  const message = JSON.parse(String(fetchMock.mock.lastCall![1]?.body));
  return { ...sent, message, code: /^\d{6}/.exec(message.subject)![0] };
}
const wrong = (code: string) => (code === "000000" ? "000001" : "000000");

describe("signing in with an emailed code", () => {
  it("creates an account once, whatever the address's letter case", async () => {
    const first = await ask(" New.Person@Example.test ");
    expect(first.message.to).toEqual(["new.person@example.test"]);
    expect(await pendingSignInEmail(first.id)).toBe("new.person@example.test");
    const user = await redeemSignInCode(first.id, `${first.code.slice(0, 3)} ${first.code.slice(3)}`);
    expect(user).toMatchObject({ email: "new.person@example.test", name: null });

    const again = await ask("new.person@example.test");
    expect(await redeemSignInCode(again.id, again.code)).toMatchObject({ id: user!.id });
    expect(await prisma.user.count()).toBe(1);
  });

  it("signs in to the account Google made for the same address", async () => {
    const user = await seedUser({ name: "Gia Google" });
    const { id, code } = await ask(user.email);
    expect(await redeemSignInCode(id, code)).toMatchObject({ id: user.id, name: "Gia Google" });
  });

  it("works once, even when submitted twice together", async () => {
    const { id, code } = await ask("a@example.test");
    const results = await Promise.all([redeemSignInCode(id, code), redeemSignInCode(id, code)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await redeemSignInCode(id, code)).toBeNull();
    expect(await pendingSignInEmail(id)).toBeNull();
  });

  it("needs the request it was sent for", async () => {
    const [mine, theirs] = [await ask("a@example.test"), await ask("a@example.test")];
    if (mine.code !== theirs.code) expect(await redeemSignInCode(theirs.id, mine.code)).toBeNull();
    expect(await redeemSignInCode(undefined, mine.code)).toBeNull();
    expect(await redeemSignInCode(mine.id, mine.code)).not.toBeNull();
  });

  it("stops after five wrong tries, also when they come at once", async () => {
    const { id, code } = await ask("a@example.test");
    await Promise.all(Array.from({ length: 5 }, () => redeemSignInCode(id, wrong(code))));
    expect(await redeemSignInCode(id, code)).toBeNull();
    expect(await prisma.user.count()).toBe(0);
  });

  it("expires after ten minutes", async () => {
    const { id, code } = await ask("a@example.test");
    const { createdAt, expiresAt } = await prisma.signInCode.findUniqueOrThrow({ where: { id } });
    expect((expiresAt.getTime() - createdAt.getTime()) / 60_000).toBeCloseTo(10, 0);
    await prisma.signInCode.update({ where: { id }, data: { expiresAt: new Date() } });
    expect(await redeemSignInCode(id, code)).toBeNull();
  });

  it("stores neither the code nor the network address", async () => {
    const { id, code } = await ask("a@example.test", "203.0.113.9");
    const row = JSON.stringify(await prisma.signInCode.findUnique({ where: { id } }));
    expect(row).not.toContain(`"${code}"`);
    expect(row).not.toContain("203.0.113.9");
  });
});

describe("limits on sending codes", () => {
  it("allows five an hour per address, also when asked for together", async () => {
    const results = await Promise.all(
      Array.from({ length: 7 }, () => sendSignInCode("a@example.test", null)),
    );
    expect(results.filter((r) => "id" in r)).toHaveLength(5);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(await sendSignInCode("b@example.test", null)).toHaveProperty("id");
  });

  const seedCodes = (count: number, data: { ipHash?: string; createdAt?: Date } = {}) =>
    prisma.signInCode.createMany({
      data: Array.from({ length: count }, (_, i) => ({
        id: `seed-${i}`,
        email: `person-${i}@example.test`,
        codeHash: "x",
        expiresAt: new Date(),
        ...data,
      })),
    });

  it("allows twenty an hour per network", async () => {
    const { id } = await ask("a@example.test", "203.0.113.9");
    const { ipHash } = await prisma.signInCode.findUniqueOrThrow({ where: { id } });
    await seedCodes(19, { ipHash: ipHash! });
    expect(await sendSignInCode("b@example.test", "203.0.113.9")).toHaveProperty("error");
    expect(await sendSignInCode("b@example.test", "203.0.113.10")).toHaveProperty("id");
  });

  it("leaves half of the day's emails for trips", async () => {
    await seedCodes(MAX_SIGN_IN_EMAILS_DAILY);
    expect(await sendSignInCode("a@example.test", null)).toEqual({
      error: expect.stringContaining("busy today"),
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forgets requests after a day", async () => {
    await seedCodes(2, { createdAt: new Date(Date.now() - 25 * 3_600_000) });
    await ask("a@example.test");
    expect(await prisma.signInCode.count()).toBe(1);
    await deleteOldSignInCodes();
    expect(await prisma.signInCode.count()).toBe(1);
  });
});

it("says so when the email can't be sent, or email isn't set up", async () => {
  fetchMock.mockResolvedValueOnce(new Response("no", { status: 429 }));
  expect(await sendSignInCode("a@example.test", null)).toEqual({
    error: "We couldn't send the email. Please try again.",
  });
  vi.stubEnv("RESEND_API_KEY", "");
  expect(await sendSignInCode("a@example.test", null)).toHaveProperty("error");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each(["", "a", "a@b", "a@b.c", "a b@example.test", "a@example.test,b@example.test", "<a@example.test>", "a@example.test\nBcc: b@example.test"])(
  "refuses %j as an address",
  (input) => expect(normalizeEmail(input)).toBeNull(),
);

it("saves a tidied name and goes on only to a page in Roam", async () => {
  const user = await prisma.user.create({ data: { email: "a@example.test" } });
  expect(await saveMyName("Ann", "/trips")).toMatchObject({ success: false });
  actAs(user.id);
  expect(await saveMyName("   ", "/trips")).toMatchObject({ success: false });
  expect(await saveMyName("a".repeat(61), "/trips")).toMatchObject({ success: false });
  expect(await outcomeOf(saveMyName("  Ann \n Lee ", "https://evil.example"))).toEqual({
    redirectedTo: "/trips",
  });
  expect(await prisma.user.findUnique({ where: { id: user.id } })).toMatchObject({ name: "Ann Lee" });
});

it("forgets a deleted account's address but still counts its codes, and it can start over", async () => {
  const first = await ask("a@example.test");
  const user = await redeemSignInCode(first.id, first.code);
  actAs(user!.id);
  await expect(deleteMyAccount("DELETE")).rejects.toThrow("accountDeleted");
  expect(await prisma.signInCode.findMany()).toMatchObject([{ email: "", usedAt: expect.any(Date) }]);
  const next = await ask("a@example.test");
  expect((await redeemSignInCode(next.id, next.code))!.id).not.toBe(user!.id);
});
