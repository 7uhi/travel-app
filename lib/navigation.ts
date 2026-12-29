const BASE = "http://roam.invalid";

/**
 * Where to go after signing in. Auth.js hands the sign-in page an absolute
 * callbackUrl; only its path is kept, so it can never lead to another site.
 */
export function signInReturnPath(callbackUrl: unknown): string {
  const fallback = "/trips";
  if (typeof callbackUrl !== "string") return fallback;
  if (callbackUrl.startsWith("/")) return safeLocalPath(callbackUrl, fallback);
  try {
    const { pathname, search, hash } = new URL(callbackUrl);
    // "/" is Auth.js's default when nobody asked for a particular page.
    if (pathname === "/") return fallback;
    return safeLocalPath(`${pathname}${search}${hash}`, fallback);
  } catch {
    return fallback;
  }
}

/** The step that asks for a name, which signing in by email doesn't bring. */
export const nameStepPath = (next: string) =>
  `/account/name?next=${encodeURIComponent(next)}`;

/**
 * Returns `next` only if it's a path inside this app, else `fallback`. A
 * prefix check isn't enough: browsers treat "/\\evil.example" like
 * "//evil.example", and tabs or newlines are stripped before parsing. So the
 * value is resolved the way a browser would and must land on the same
 * origin; only the normalized path, query, and hash are returned.
 */
export function safeLocalPath(next: unknown, fallback: string): string {
  if (typeof next !== "string" || !next.startsWith("/")) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return fallback;
  try {
    const url = new URL(next, BASE);
    if (url.origin !== BASE) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
