const LOCAL_HOSTS = new Set(["", "localhost", "127.0.0.1", "[::1]"]);

/**
 * Stops `next dev` from using a database on another machine, so a production
 * connection string left in .env can't be read or changed by local testing.
 * Production, builds, and test runs are unaffected. The error never includes
 * the URL, which holds the password.
 */
export function assertSafeDevDatabase(env: {
  NODE_ENV?: string;
  DATABASE_URL?: string;
  ALLOW_REMOTE_DATABASE?: string;
}): void {
  if (env.NODE_ENV !== "development" || env.ALLOW_REMOTE_DATABASE === "1") return;
  if (!env.DATABASE_URL) return;

  let url: URL;
  try {
    url = new URL(env.DATABASE_URL);
  } catch {
    return; // Prisma reports a malformed URL itself.
  }
  // Postgres lets ?host= override the host in the URL.
  const hosts = [url.hostname, url.searchParams.get("host") ?? ""];
  if (hosts.every((host) => LOCAL_HOSTS.has(host) || host.startsWith("/"))) return;

  throw new Error(
    "DATABASE_URL in .env points at a database on another machine, so local " +
      "development could change real data. Point it at a local database (see " +
      "README.md), or set ALLOW_REMOTE_DATABASE=1 if you mean to use this one.",
  );
}
