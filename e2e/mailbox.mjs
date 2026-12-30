/*
 * Stands in for Resend while the browser tests run (playwright.config.ts): it
 * keeps what the app sends, and GET /emails?to=<address> reads it back.
 */
import { createServer } from "node:http";

const emails = [];

createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  if (request.method === "POST") {
    let body = "";
    for await (const chunk of request) body += chunk;
    emails.push(JSON.parse(body));
    response.end('{"id":"e2e"}');
    return;
  }
  const to = url.searchParams.get("to");
  response.end(JSON.stringify(emails.filter((email) => email.to.includes(to))));
}).listen(Number(process.argv[2]));
