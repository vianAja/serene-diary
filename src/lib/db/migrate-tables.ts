import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { getDb } from "./client";

async function main() {
  const db = getDb();
  if (!db) {
    console.error(
      "DATABASE_URL is not configured. Run supabase/migrations/20261219_kuliah_and_auth.sql in Supabase SQL Editor, or set DATABASE_URL and re-run.",
    );
    process.exit(1);
  }

  const migrationPath = path.join(
    process.cwd(),
    "supabase",
    "migrations",
    "20261219_kuliah_and_auth.sql",
  );
  const migrationSql = fs.readFileSync(migrationPath, "utf8");

  console.log("Applying idempotent SQL migration:", migrationPath);
  await db.execute(sql.raw(migrationSql));

  const res = await db.execute(
    sql.raw(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;",
    ),
  );
  console.log("Verified public tables in Supabase:", res);
  console.log("Migration complete!");
  process.exit(0);
}

main().catch((err) => {
  console.error("Migration fatal error:", err);
  process.exit(1);
});
