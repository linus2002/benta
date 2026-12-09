/**
 * Local development PostgreSQL (real Postgres binaries via `embedded-postgres`).
 * No Docker or system install needed. Data persists in ./.data/postgres.
 *
 *   npm run db:start      # keep this running in its own terminal
 *
 * Production: ignore this script and point DATABASE_URL at your managed Postgres.
 */
import EmbeddedPostgres from "embedded-postgres";
import path from "node:path";
import fs from "node:fs";

const PORT = Number(process.env.DEV_PG_PORT ?? 54330);
const DB_NAME = process.env.DEV_PG_DB ?? "palengke";
const dataDir = path.resolve(process.cwd(), ".data/postgres");

async function main() {
  const isNew = !fs.existsSync(path.join(dataDir, "PG_VERSION"));
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "postgres",
    password: "postgres",
    port: PORT,
    persistent: true,
    // Force UTF-8 regardless of the OS locale (Windows defaults to WIN1252).
    initdbFlags: ["--encoding=UTF8", "--locale=C", "--lc-collate=C", "--lc-ctype=C"],
    onLog: (m) => { if (process.env.PG_DEBUG) console.log("[postgres]", m); },
    onError: (e) => console.error("[postgres]", e),
  });

  if (isNew) {
    console.log("Initialising new local Postgres cluster…");
    await pg.initialise();
  }
  await pg.start();
  if (isNew) await pg.createDatabase(DB_NAME);
  else {
    const client = pg.getPgClient();
    await client.connect();
    const r = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [DB_NAME]);
    await client.end();
    if (r.rowCount === 0) await pg.createDatabase(DB_NAME);
  }

  console.log(`\n✔ Postgres ready: postgresql://postgres:postgres@localhost:${PORT}/${DB_NAME}\n  (Ctrl+C to stop)`);

  const shutdown = async () => {
    console.log("\nStopping Postgres…");
    await pg.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  // keep alive
  setInterval(() => {}, 1 << 30);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
