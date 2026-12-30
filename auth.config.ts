import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

/**
 * Adapter-free Auth.js config: no Prisma here, so proxy.ts can use it without
 * pulling in the database client. auth.ts spreads this and adds the adapter.
 *
 * JWT session strategy (not database sessions) for the same reason — the
 * proxy can verify the session cookie without a database round-trip.
 */
export default {
  providers: [
    // Someone who first signed in with an emailed code gets the same account
    // when they use Google later. Both prove they own the address: Google's
    // side is checked in the signIn callback below, the code's by redeeming it.
    Google({ allowDangerousEmailAccountLinking: true }),
  ],
  session: { strategy: "jwt" },
  // Our own page for sign-in, and for errors on the way back from Google.
  pages: { signIn: "/signin", error: "/signin" },
  callbacks: {
    signIn({ account, profile }) {
      return account?.provider !== "google" || profile?.email_verified === true;
    },
    session({ session, token }) {
      // token.sub is the database user id (set by the adapter at sign-in)
      if (token.sub) session.user.id = token.sub;
      return session;
    },
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      if (["/trips", "/profile", "/account"].some((path) => pathname.startsWith(path))) {
        return Boolean(auth?.user); // false -> redirect to sign-in
      }
      return true;
    },
  },
} satisfies NextAuthConfig;
