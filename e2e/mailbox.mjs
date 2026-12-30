/*
 * Stands in for outside services while the browser tests run
 * (playwright.config.ts). For Resend it keeps what the app sends, and
 * GET /emails?to=<address> reads it back. For Geoapify it knows a few places,
 * and for Frankfurter one exchange rate.
 */
import { createServer } from "node:http";

const emails = [];

const PLACES = {
  "Pena Palace, Sintra": { lat: 38.7876, lon: -9.3906 },
  "Belém Tower, Lisbon, Portugal": { lat: 38.6916, lon: -9.216 },
  "Casa Azul, Lisbon": { lat: 38.7139, lon: -9.1334 },
};

createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  if (request.method === "POST") {
    let body = "";
    for await (const chunk of request) body += chunk;
    emails.push(JSON.parse(body));
    response.end('{"id":"e2e"}');
    return;
  }
  if (url.pathname === "/v1/geocode/search") {
    const place = PLACES[url.searchParams.get("text")];
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ results: place ? [place] : [] }));
    return;
  }
  if (url.pathname === "/v2/rates") {
    const { base, quotes, date } = Object.fromEntries(url.searchParams);
    // Only yen to dollars, so tests can also see a rate that isn't there.
    const known = base === "JPY" && quotes === "USD";
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(known ? [{ date: date ?? "2030-01-01", base, quote: quotes, rate: 0.0062 }] : []));
    return;
  }
  const to = url.searchParams.get("to");
  response.end(JSON.stringify(emails.filter((email) => email.to.includes(to))));
}).listen(Number(process.argv[2]));
