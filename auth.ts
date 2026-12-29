import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import Credentials from "next-auth/providers/credentials";

import authConfig from "@/auth.config";
import { activeUser } from "@/lib/account";
import { prisma } from "@/lib/prisma";
import { redeemSignInCode } from "@/lib/sign-in-code";

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  ...authConfig,
  providers: [
    ...authConfig.providers,
    // Not in auth.config.ts, because it needs the database.
    Credentials({
      id: "email-code",
      credentials: { request: {}, code: {} },
      authorize: ({ request, code }) => redeemSignInCode(request, code),
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    /**
     * Sessions are stateless JWTs that outlive whatever happens to the
     * account, so every server-side session check confirms the user still
     * exists and hasn't deleted their account. Returning null ends the
     * session (Auth.js clears the cookie where it can). proxy.ts keeps the
     * adapter-free config and skips this — the pages and actions behind it
     * all go through auth() and get no session. The name comes along, so a
     * changed one shows at once.
     */
    async jwt({ token }) {
      if (!token.sub) return token;
      const user = await activeUser(token.sub);
      return user && { ...token, name: user.name };
    },
  },
});
