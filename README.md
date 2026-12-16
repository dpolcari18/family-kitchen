# Family Kitchen

A private website where relatives share recipes within a family.

## Run it on this computer

Needs Node 22 and Postgres (`brew install postgresql`).

1. `npm install`
2. `npm run setup`, which writes `.env.local`
3. `npm run db:start`, then `npm run db:migrate`
4. Optionally `npm run db:seed`, which adds the Rossi family: Rosa (the organizer) and Marco, with
   a few shared recipes. Running it again resets just those two and their recipes.
5. `npm run dev`, then open http://localhost:3001

No Google details are needed here. The sign-in page shows **Sign in as…** instead: pick someone
already in the local database, or type a first name to add a new person (with a made-up
`@family-kitchen.test` address). That makes it easy to try the site as several relatives.

This works only when all three hold: the site runs with `npm run dev`, `.env.local` has
`DEV_SIGN_IN="1"` (which `npm run setup` writes, and `setup:launch` never does), and
`BETTER_AUTH_URL` is a localhost address. A production build (`next build`, Vercel) always has it
off, and `npm run test:e2e` checks that.

To try real Google sign-in locally, add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (below) to
`.env.local`; both buttons then appear. The site always uses port 3001, because the address has to
match the one registered with Google exactly.

`npm run db:stop` stops the local database.

### Google sign-in details

In the [Google Cloud console](https://console.cloud.google.com/):

1. Create a project, then set up the OAuth consent screen: audience **External**, scopes only
   `openid`, `email` and `profile`.
2. Create an OAuth client of type **Web application** with these redirect addresses:
   - `http://localhost:3001/api/auth/callback/google`
   - `https://YOUR-SITE/api/auth/callback/google` (once you know it)
3. Copy the client ID and secret into `.env.launch` (and `.env.local` if you want Google there too).

While the app is in "Testing", only test users you list can sign in. Switch it to
**In production** before inviting family.

## Launch it

1. **Neon:** create a project. Put its direct (not pooled) connection string in a new file called
   `.env.launch`, as `ADMIN_DATABASE_URL="..."`.
2. `npm run setup:launch` creates the restricted roles' passwords and the cookie secret.
3. `npm run db:migrate:launch` creates the tables and access rules.
4. Create Google sign-in details (above) and put them in `.env.launch`, along with your own Google
   address as `BOOTSTRAP_OWNER_EMAIL`. That lets you in without an invitation.
5. **Vercel:** import the repository. Add every setting from `.env.launch` to the Production
   environment **except `ADMIN_DATABASE_URL`**, which the website must never have.
   `BETTER_AUTH_URL` is the site's address, starting with `https://`.
6. Add the site's redirect address to the Google client, and switch Google to "In production".
7. **Photos:** in the Vercel project, open **Storage**, create a **Blob** store with access set to
   **Private**, and connect it to the project. That adds `BLOB_READ_WRITE_TOKEN` for you. Without
   it, uploading a photo fails on the real site. (On this computer, photos are saved in
   `.local/photos` instead.)
8. In Vercel's firewall, add a rate limit for paths starting with `/api/auth`, `/invite` and
   `/sign-in` (for example 30 requests a minute per IP address).
9. Sign in yourself, create the family, then remove `BOOTSTRAP_OWNER_EMAIL` from Vercel and redeploy.

Run `npm run db:migrate:launch` again whenever a new file appears in `drizzle/`.

**There are no automatic backups.** Neon's free plan can only go back a few hours.

## How privacy and access work

- **Who can see what** is decided twice: in `src/server/dal/` and by row-level security in
  `drizzle/0001_init.sql`. Either alone is enough; the tests check each separately. A change to
  one needs the same change to the other.
- **Pages and actions never query the database directly.** They call `src/server/dal/`, where every
  function starts with `requireUser()`. The only exception is `previewInvite`.
- **Personal data** is limited to name and email. Photos, Google tokens, IP addresses and browser
  details are stripped in `src/server/auth.ts` and refused by the database. Google, Vercel and Neon
  still handle connection data under their own policies.
- **Invitation links** work once, last 7 days, and are stored only as hashes.

## Checks

| Command | What it checks |
|---|---|
| `npm test` | Sign-in, privacy and every access rule, against a real database |
| `npm run test:e2e` | The whole site in Chrome, phone and desktop sizes, including accessibility |
| `npm run typecheck`, `npm run lint` | Types and style |

Tests use only the local `kitchen_test` database, which they erase each time.
