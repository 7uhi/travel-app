import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

import { emailPage, sendEmail, type EmailContent } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { reportError } from "@/lib/report-error";

/*
 * Signing in with a 6-digit code sent by email. A code rather than a link:
 * mail apps open links in their own browser, which would sign the person in
 * somewhere other than where they started, and mail scanners open links too.
 *
 * A code works only together with the id of its request, which stays in a
 * cookie in the browser that asked (actions/sign-in.ts). So nobody can guess
 * at a code they didn't ask for, and asking for codes to someone else's
 * address doesn't cancel theirs.
 */

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

const MAX_PER_ADDRESS_HOURLY = 5;
/** Generous, since a whole group may sign in from one Wi-Fi network. */
const MAX_PER_NETWORK_HOURLY = 20;
/** Resend's free plan sends 100 a day; trip emails get the other half. */
export const MAX_SIGN_IN_EMAILS_DAILY = 50;

interface Config {
  apiKey: string;
  from: string;
  secret: string;
}

function config(): Config | null {
  const setting = (name: string) => process.env[name]?.trim() ?? "";
  const apiKey = setting("RESEND_API_KEY");
  const from = setting("EMAIL_FROM");
  const secret = setting("AUTH_SECRET");
  return apiKey && from && secret ? { apiKey, from, secret } : null;
}

/** Whether to offer email sign-in: only when Roam can send email. */
export const isEmailSignInEnabled = () => config() !== null;

const hash = (secret: string, purpose: string, value: string) =>
  createHmac("sha256", secret).update(`${purpose}:${value}`).digest("base64url");

/** The address in the form accounts are stored in, or null when it isn't one. */
export function normalizeEmail(input: string): string | null {
  const email = input.normalize("NFKC").trim().toLowerCase();
  if (email.length > 254) return null;
  return /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\.]{2,}$/.test(email)
    ? email
    : null;
}

/**
 * Emails a new code and returns its request id. The answer never depends on
 * whether the address has an account.
 */
export async function sendSignInCode(
  input: string,
  ip: string | null,
): Promise<{ id: string; email: string } | { error: string }> {
  const settings = config();
  if (!settings) return { error: "Email sign-in isn't available right now." };
  const email = normalizeEmail(input);
  if (!email) return { error: "Enter a valid email address." };

  const now = Date.now();
  const id = randomBytes(32).toString("base64url");
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const ipHash = ip && hash(settings.secret, "sign-in-ip", ip);

  const refusal = await prisma.$transaction(async (tx) => {
    // One at a time, so requests sent together can't all slip under a limit.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('sign-in-codes'))`;
    await deleteOldSignInCodes(tx);
    const lastHour = { gt: new Date(now - HOUR_MS) };
    const today = new Date(new Date(now).toISOString().slice(0, 10));
    if (
      (await tx.signInCode.count({ where: { email, createdAt: lastHour } })) >=
        MAX_PER_ADDRESS_HOURLY ||
      (ipHash &&
        (await tx.signInCode.count({ where: { ipHash, createdAt: lastHour } })) >=
          MAX_PER_NETWORK_HOURLY)
    ) {
      return "Too many codes were sent. Try again in an hour.";
    }
    if (
      (await tx.signInCode.count({ where: { createdAt: { gte: today } } })) >=
      MAX_SIGN_IN_EMAILS_DAILY
    ) {
      reportError("sendSignInCode", new Error("Daily sign-in email limit reached"));
      return "Email sign-in is busy today. Try Google, or come back tomorrow.";
    }
    await tx.signInCode.create({
      data: {
        id,
        email,
        codeHash: hash(settings.secret, "sign-in-code", `${id}:${code}`),
        ipHash,
        expiresAt: new Date(now + CODE_MINUTES * 60_000),
      },
    });
    return null;
  });
  if (refusal) return { error: refusal };

  try {
    const response = await sendEmail({
      apiKey: settings.apiKey,
      from: settings.from,
      to: [email],
      idempotencyKey: `sign-in-${id}`,
      ...codeEmail(code),
    });
    // The status only: Resend's message can repeat the person's address.
    if (!response.ok) throw new Error(`Resend answered ${response.status}`);
  } catch (error) {
    // The row stays, so a failing address still counts toward the limits.
    reportError("sendSignInCode", error);
    return { error: "We couldn't send the email. Please try again." };
  }
  return { id, email };
}

/** The address a request that can still be answered was sent to. */
export async function pendingSignInEmail(id: string | undefined): Promise<string | null> {
  if (!id) return null;
  const request = await prisma.signInCode.findFirst({
    where: { id, ...usable() },
    select: { email: true },
  });
  return request?.email ?? null;
}

/**
 * The person a right code signs in, creating their account if the address is
 * new; null for a wrong, used, or expired one.
 */
export async function redeemSignInCode(id: unknown, code: unknown) {
  const secret = config()?.secret;
  if (!secret || typeof id !== "string" || typeof code !== "string") return null;

  // Counted before the code is looked at, so parallel guesses can't share a try.
  const { count } = await prisma.signInCode.updateMany({
    where: { id, ...usable() },
    data: { attempts: { increment: 1 } },
  });
  if (count === 0) return null;
  const request = await prisma.signInCode.findUnique({ where: { id } });
  if (!request) return null;

  const expected = Buffer.from(request.codeHash);
  const given = Buffer.from(hash(secret, "sign-in-code", `${id}:${code.replace(/\s/g, "")}`));
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;

  // Marked used rather than deleted, so it still counts toward the limits.
  const claimed = await prisma.signInCode.updateMany({
    where: { id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (claimed.count === 0) return null;

  return prisma.user.upsert({
    where: { email: request.email },
    create: { email: request.email, emailVerified: new Date() },
    update: { emailVerified: new Date() },
    select: { id: true, name: true, email: true, image: true },
  });
}

const usable = () => ({
  usedAt: null,
  expiresAt: { gt: new Date() },
  attempts: { lt: MAX_ATTEMPTS },
});

/** Requests are kept for a day, for the limits. Also run daily by the cron job. */
export async function deleteOldSignInCodes(
  db: Pick<typeof prisma, "signInCode"> = prisma,
): Promise<void> {
  await db.signInCode.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - DAY_MS) } },
  });
}

export function codeEmail(code: string): EmailContent {
  const expiry = `It works for ${CODE_MINUTES} minutes, in the browser where you asked for it.`;
  const ignore = "Didn't ask for this? You can ignore this email. Never share this code with anyone.";
  return {
    subject: `${code} is your Roam code`,
    text: `Your Roam sign-in code is ${code}\n\n${expiry}\n\n${ignore}`,
    html: emailPage(
      `<p style="margin:0">Your Roam sign-in code is</p>
      <p style="margin:12px 0;font-size:32px;font-weight:700;letter-spacing:6px">${code}</p>
      <p style="margin:0">${expiry}</p>`,
      ignore,
      process.env.APP_URL?.trim() ?? "",
    ),
  };
}
