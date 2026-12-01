# Flappy Bird (Cloudflare Pages + D1)

Flappy Bird with real accounts, saved best scores and a global leaderboard.

```
public/index.html          the game (static site)
functions/api/[[path]].js  backend API (Cloudflare Pages Function)
schema.sql                 database tables for Cloudflare D1
```

## Setup (about 5 minutes, no command line needed)

1. Push this folder to a GitHub repository.
2. In Cloudflare: **Storage & Databases -> D1 SQL Database -> Create** a database (e.g. `flappy-db`).
3. Open the database -> **Console**, paste the contents of `schema.sql`, and run it.
4. **Workers & Pages -> Create -> Pages -> Connect to Git**, pick your repo.
   - Build command: leave empty
   - Build output directory: `public`
5. After the first deploy: your Pages project -> **Settings -> Bindings -> Add -> D1 database**.
   - Variable name: `DB` (must be exactly this)
   - Select your `flappy-db` database
6. Go to **Deployments** and redeploy so the binding takes effect. Open your `*.pages.dev` link.

## Notes
- Passwords are salted and hashed (PBKDF2) on the server; sessions are random tokens stored in D1.
- Scores are reported by the browser, so a determined player could fake one.
