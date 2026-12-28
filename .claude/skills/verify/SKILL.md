---
name: verify
description: How to run and e2e-verify travel-app locally — dev server, minted Auth.js session cookies, and driving server actions with curl.
---

# Verifying travel-app changes end-to-end

Setup, the local database, and the three test suites are in `README.md`. This
covers checking a change by hand against the dev server.

The test suites wipe their database, so never point them at the development
one. Typecheck with `npm run typecheck`, not `npx tsc`, which fetches an
unrelated package when dependencies aren't installed.

## Launch

`npm run dev` serves <http://localhost:3000>. If that port is taken it uses the
next free one, so read the port from the startup log. Stopping the command can
leave its `next-server` process behind, still serving old code: check
`lsof -nP -iTCP:3000 -sTCP:LISTEN` and stop the leftover one you started.

## Signing in without Google

Mint a session cookie for an existing `User` row. The script must sit inside
the project so `next-auth` resolves; delete it afterwards.

```js
// mint.tmp.mjs — node mint.tmp.mjs <userId> <email> <name>
import "dotenv/config";
import { encode } from "next-auth/jwt";
const [id, email, name] = process.argv.slice(2);
console.log(await encode({
  token: { sub: id, id, email, name },
  secret: process.env.AUTH_SECRET,
  salt: "authjs.session-token",
}));
```

The token is the last line it prints. Send it as
`Cookie: authjs.session-token=<token>`. To test other roles, add users to
`"User"` and `"TripMember"` with psql.

## Calling server actions with curl

Load the page once so the dev server compiles it, then look up the action's id:

```bash
action_id() {
  node -e 'const m = JSON.parse(require("fs").readFileSync(".next/dev/server/server-reference-manifest.json"));
    for (const [id, a] of Object.entries(m.node)) if (a.exportedName === process.argv[1]) console.log(id)' "$1"
}

curl -s -X POST "http://localhost:3000/trips/<tripId>/<tab>" \
  -H "Cookie: authjs.session-token=$TOK" \
  -H "Next-Action: $(action_id addIdea)" \
  -H "Content-Type: text/plain;charset=UTF-8" \
  --data-raw '["<tripId>",{"title":"Test idea"}]' | grep -o '{"success".*' | head -1
```

## What to check

- Permissions: repeat each change as owner, editor, viewer, and non-member, and
  expect `{"success":false,"error":...}` where it isn't allowed.
- Page HTML: React puts `<!-- -->` between pieces of text, so grep loosely.
- Anything visual: take screenshots at desktop and 375px widths. Playwright is
  a dev dependency; pass the minted cookie to `context.addCookies`, or write an
  e2e test with the `signIn` fixture in `e2e/fixtures.ts`.
- Afterwards, delete the rows you added and undo any settings you changed.

Tailwind: conflicting width classes (`w-full` in a shared class string plus
`w-32` where it's used) resolve by stylesheet order, not class order, so keep
widths out of shared class strings.
