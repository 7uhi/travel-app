/**
 * Daily exchange rates from Frankfurter (frankfurter.dev), which blends the
 * rates central banks publish. It's free without a key, also for commercial
 * use, and only ever learns two currencies and a day: the server asks, so it
 * never sees who is adding an expense.
 *
 * Rates only suggest what an expense came to in the trip's currency. The
 * amount itself is saved, so balances never move with the rate.
 * EXCHANGE_RATES_BASE_URL points the browser tests at a stand-in.
 */

const API = `${process.env.EXCHANGE_RATES_BASE_URL ?? "https://api.frankfurter.dev"}/v2/rates`;
const TIMEOUT_MS = 4_000;
const HOUR = 60 * 60;

/**
 * What one unit of `from` was worth in `to` on a day ("YYYY-MM-DD"), or the
 * latest rate for today and later. Throws when there is none.
 */
export async function findExchangeRate(
  from: string,
  to: string,
  day: string,
  now = new Date(),
): Promise<{ rate: number; day: string }> {
  const past = day < now.toISOString().slice(0, 10);
  const query = new URLSearchParams({ base: from, quotes: to, ...(past && { date: day }) });
  const response = await fetch(`${API}?${query}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    next: { revalidate: past ? 30 * 24 * HOUR : HOUR },
  });
  if (!response.ok) throw new Error(`Frankfurter answered ${response.status}`);
  const [found]: { date: string; rate: number }[] = await response.json();
  if (!found || !(found.rate > 0)) throw new Error(`Frankfurter has no ${from} to ${to} rate`);
  return { rate: found.rate, day: found.date };
}
