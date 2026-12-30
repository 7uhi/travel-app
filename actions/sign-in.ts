"use server";

import { AuthError } from "next-auth";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { signIn } from "@/auth";
import { fail, type ActionResult } from "@/lib/action-result";
import { nameStepPath, signInReturnPath } from "@/lib/navigation";
import { prisma } from "@/lib/prisma";
import { reportError } from "@/lib/report-error";
import { pendingSignInEmail, sendSignInCode } from "@/lib/sign-in-code";
import { SIGN_IN_COOKIE, SIGN_IN_COOKIE_MAX_AGE } from "@/lib/sign-in-cookie";

/** Emails a sign-in code, and remembers in this browser which one was asked for. */
export async function requestSignInCode(
  email: string,
): Promise<ActionResult<{ email: string }>> {
  if (typeof email !== "string") return fail("Enter a valid email address.");
  try {
    // Vercel sets this header itself, so visitors can't choose it.
    const forwarded = (await headers()).get("x-forwarded-for");
    const sent = await sendSignInCode(email, forwarded?.split(",")[0].trim() || null);
    if ("error" in sent) return fail(sent.error);
    (await cookies()).set(SIGN_IN_COOKIE, sent.id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SIGN_IN_COOKIE_MAX_AGE,
    });
    return { success: true, data: { email: sent.email } };
  } catch (error) {
    reportError("requestSignInCode", error);
    return fail("We couldn't send the email. Please try again.");
  }
}

/** Signs in with the code and goes on to `returnTo`, so it only returns failures. */
export async function submitSignInCode(
  code: string,
  returnTo: string,
): Promise<ActionResult<never>> {
  const jar = await cookies();
  const request = jar.get(SIGN_IN_COOKIE)?.value;
  let destination = signInReturnPath(returnTo);
  try {
    const email = await pendingSignInEmail(request);
    if (!email) return fail("That code no longer works. Send a new one.");
    // Redeems the code in auth.ts, where the session is made.
    await signIn("email-code", { request, code, redirect: false });
    const user = await prisma.user.findUnique({ where: { email }, select: { name: true } });
    if (!user?.name) destination = nameStepPath(destination);
  } catch (error) {
    if (error instanceof AuthError && error.type === "CredentialsSignin") {
      return fail("That code isn't right. Check the newest email and try again.");
    }
    reportError("submitSignInCode", error);
    return fail("Sign-in didn't go through. Please try again.");
  }
  jar.delete(SIGN_IN_COOKIE);
  redirect(destination);
}

/** Goes back to the email step, to use another address. */
export async function forgetSignInCode(): Promise<void> {
  (await cookies()).delete(SIGN_IN_COOKIE);
}
