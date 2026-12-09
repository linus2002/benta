/**
 * DEV ONLY: issue a session for a demo account and print the cookie value, so authenticated
 * pages can be exercised with curl / automated checks.
 *   npx tsx scripts/dev-session.ts buyer1@palengke.test
 * Refuses to run in production and only works for demo (isDemo) users.
 */
import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import { Client } from "pg";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("dev-session is disabled in production");
  const email = process.argv[2];
  if (!email) throw new Error("usage: tsx scripts/dev-session.ts <email>");
  const pg = new Client({ connectionString: process.env.DATABASE_URL });
  await pg.connect();
  try {
    const u = await pg.query<{ id: string }>(`SELECT id FROM "User" WHERE email = $1 AND "isDemo" = true`, [email]);
    if (!u.rows[0]) throw new Error(`No demo user ${email}`);
    const token = randomBytes(32).toString("base64url");
    const hash = createHash("sha256").update(token).digest("hex");
    await pg.query(
      `INSERT INTO "Session" (id, "tokenHash", "userId", "userAgent", "expiresAt", "createdAt", "lastUsedAt")
       VALUES ($1, $2, $3, 'dev-session script', now() + interval '1 day', now(), now())`,
      [`dev_${randomBytes(8).toString("hex")}`, hash, u.rows[0].id],
    );
    console.log(`plk_session=${token}`);
  } finally {
    await pg.end();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
