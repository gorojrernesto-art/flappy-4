// Cloudflare Pages Function: handles every /api/* request using the D1 database bound as "DB".

const enc = new TextEncoder();
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const toHex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
const randomHex = n => toHex(crypto.getRandomValues(new Uint8Array(n)));

async function derive(password, salt) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100000 }, key, 256);
  return toHex(bits);
}

async function newSession(db, userId) {
  const token = randomHex(32);
  await db.prepare("INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)")
    .bind(token, userId, Date.now()).run();
  return token;
}

async function getUser(db, request) {
  const token = (request.headers.get("Authorization") || "").replace("Bearer ", "");
  if (!token) return null;
  return db.prepare(
    "SELECT users.id, users.username, users.best FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token = ?"
  ).bind(token).first();
}

export async function onRequest({ request, env }) {
  const db = env.DB;
  if (!db) return json({ error: "Database not connected. Bind a D1 database named DB." }, 500);

  const path = new URL(request.url).pathname.replace(/\/$/, "");
  const method = request.method;

  try {
    if (path === "/api/leaderboard" && method === "GET") {
      const { results } = await db.prepare(
        "SELECT username, best FROM users WHERE best > 0 ORDER BY best DESC LIMIT 10").all();
      return json(results);
    }

    if ((path === "/api/register" || path === "/api/login") && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const username = String(body.username || "").trim();
      const password = String(body.password || "");

      if (path === "/api/register") {
        if (!/^[A-Za-z0-9_]{3,20}$/.test(username))
          return json({ error: "Username: 3-20 letters, numbers or _" }, 400);
        if (password.length < 6 || password.length > 100)
          return json({ error: "Password needs 6+ characters." }, 400);

        const salt = randomHex(16);
        const hash = await derive(password, salt);
        let result;
        try {
          result = await db.prepare(
            "INSERT INTO users (username, salt, hash, best, created_at) VALUES (?, ?, ?, 0, ?)")
            .bind(username, salt, hash, Date.now()).run();
        } catch {
          return json({ error: "That username is taken." }, 409);
        }
        const token = await newSession(db, result.meta.last_row_id);
        return json({ token, username, best: 0 });
      }

      const user = await db.prepare("SELECT * FROM users WHERE username = ?").bind(username).first();
      if (!user || user.hash !== await derive(password, user.salt))
        return json({ error: "Wrong username or password." }, 401);
      const token = await newSession(db, user.id);
      return json({ token, username: user.username, best: user.best });
    }

    if (path === "/api/me" && method === "GET") {
      const user = await getUser(db, request);
      return user ? json({ username: user.username, best: user.best }) : json({ error: "Not logged in" }, 401);
    }

    if (path === "/api/score" && method === "POST") {
      const user = await getUser(db, request);
      if (!user) return json({ error: "Not logged in" }, 401);
      const body = await request.json().catch(() => ({}));
      const score = Math.floor(Number(body.score));
      if (!Number.isFinite(score) || score < 0 || score > 10000) return json({ error: "Invalid score" }, 400);
      await db.prepare("UPDATE users SET best = MAX(best, ?) WHERE id = ?").bind(score, user.id).run();
      const row = await db.prepare("SELECT best FROM users WHERE id = ?").bind(user.id).first();
      return json({ best: row.best });
    }

    if (path === "/api/logout" && method === "POST") {
      const token = (request.headers.get("Authorization") || "").replace("Bearer ", "");
      if (token) await db.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
      return json({ ok: true });
    }

    return json({ error: "Not found" }, 404);
  } catch (e) {
    return json({ error: "Server error" }, 500);
  }
}
