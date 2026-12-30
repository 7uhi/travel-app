import NextAuth from "next-auth";

import authConfig from "@/auth.config";

// Adapter-less NextAuth instance: gates routes via the `authorized` callback
// in auth.config.ts by verifying the session cookie, with no database
// round-trip. (Next.js 16 renamed the `middleware` file convention to `proxy`.)
const { auth } = NextAuth(authConfig);

export default auth;

/**
 * Skips what the app fetches ahead of a tap. The answer to each request that
 * comes through here renews the session cookie, so one still on its way when
 * someone signs out would sign them back in. The pages check the session
 * themselves, and each action checks access.
 *
 * Next reads this without running it, so nothing in it can be a variable.
 */
export const config = {
  matcher: [
    {
      source: "/trips/:path*",
      missing: [{ type: "header", key: "next-router-prefetch" }],
    },
    { source: "/profile", missing: [{ type: "header", key: "next-router-prefetch" }] },
    { source: "/account", missing: [{ type: "header", key: "next-router-prefetch" }] },
  ],
};
