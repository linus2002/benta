/**
 * Removes demo data (rows created by the seed, flagged `isDemo`) so the database can go live:
 * demo users, demo stores (and stores owned by demo users), demo products, and every row that
 * depends on them (orders, reviews, messages, ledger…), found by walking Postgres foreign keys.
 *
 *   npm run db:purge-demo            # dry run: prints what would be deleted, then rolls back
 *   npm run db:purge-demo -- --yes   # actually delete
 *
 * Safety: refuses (even with --yes) if real users have orders with demo stores, unless
 * --include-real-orders is also passed. Everything runs in one transaction.
 */
import "dotenv/config";
import { Client } from "pg";

type Fk = { child: string; childCol: string; parent: string; parentCol: string; rule: string };
const q = (t: string) => `"${t.replace(/"/g, '""')}"`;

async function main() {
  const yes = process.argv.includes("--yes");
  const includeReal = process.argv.includes("--include-real-orders");
  const pg = new Client({ connectionString: process.env.DATABASE_URL });
  await pg.connect();
  const counts = new Map<string, number>();
  try {
    const fks: Fk[] = (await pg.query(`
      SELECT c.conrelid::regclass::text AS child, a.attname AS "childCol", c.confrelid::regclass::text AS parent, af.attname AS "parentCol", c.confdeltype AS rule
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      JOIN pg_attribute af ON af.attrelid = c.confrelid AND af.attnum = c.confkey[1]
      WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1 AND c.connamespace = 'public'::regnamespace`)).rows
      .map((r) => ({ ...r, child: r.child.replace(/"/g, ""), parent: r.parent.replace(/"/g, "") }));

    const real = await pg.query(`SELECT COUNT(*)::int AS n FROM "Order" o JOIN "User" b ON b.id = o."buyerId" JOIN "Store" s ON s.id = o."storeId" JOIN "User" ow ON ow.id = s."ownerId"
      WHERE NOT b."isDemo" AND (s."isDemo" OR ow."isDemo")`);
    if (real.rows[0].n > 0 && !includeReal) {
      console.error(`✗ ${real.rows[0].n} order(s) by real users involve demo stores. Refund/close them first, or pass --include-real-orders to delete them too.`);
      process.exitCode = 1;
      return;
    }

    await pg.query("BEGIN");
    // Delete rows of `table` matching `where` after first deleting everything that references them
    // (cascade children too, since they may have their own restrictive dependents).
    const purge = async (table: string, where: string, depth = 0): Promise<void> => {
      if (depth > 12) throw new Error(`FK chain too deep at ${table}`);
      for (const fk of fks.filter((f) => f.parent === table && f.rule !== "n" && f.rule !== "d")) {
        if (fk.child === table) continue; // self references (e.g. category tree) are SET NULL here
        await purge(fk.child, `${q(fk.childCol)} IN (SELECT ${q(fk.parentCol)} FROM ${q(table)} WHERE ${where})`, depth + 1);
      }
      // Rows pointing at these via SET NULL are fine; rows we cleared above are gone.
      const r = await pg.query(`DELETE FROM ${q(table)} WHERE ${where}`);
      if (r.rowCount) counts.set(table, (counts.get(table) ?? 0) + r.rowCount);
    };

    const demoUsers = `"isDemo" = true`;
    await purge("Product", `"isDemo" = true OR "storeId" IN (SELECT id FROM "Store" WHERE "isDemo" OR "ownerId" IN (SELECT id FROM "User" WHERE ${demoUsers}))`);
    await purge("Store", `"isDemo" = true OR "ownerId" IN (SELECT id FROM "User" WHERE ${demoUsers})`);
    await purge("User", demoUsers);

    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    console.log([...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => `  ${t.padEnd(24)} ${n}`).join("\n") || "  (nothing to delete)");
    if (yes) {
      await pg.query("COMMIT");
      console.log(`✓ Deleted ${total} demo rows.`);
    } else {
      await pg.query("ROLLBACK");
      console.log(`Dry run: ${total} rows would be deleted. Re-run with --yes to delete.`);
    }
  } catch (e) {
    await pg.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    await pg.end();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
