import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { closeDatabase, getSqlPool } from "./client";

const MIGRATIONS_DIRECTORY = path.resolve(process.cwd(), "migrations");

interface MigrationPair {
  readonly version: string;
  readonly upPath: string;
  readonly downPath: string;
}

async function discoverMigrations(): Promise<MigrationPair[]> {
  const entries = await readdir(MIGRATIONS_DIRECTORY, { withFileTypes: true });
  const upFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".up.sql"))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));

  return upFiles.map((upFileName) => {
    const version = upFileName.slice(0, -".up.sql".length);
    return {
      version,
      upPath: path.join(MIGRATIONS_DIRECTORY, upFileName),
      downPath: path.join(MIGRATIONS_DIRECTORY, `${version}.down.sql`),
    };
  });
}

async function ensureMigrationsTable(): Promise<void> {
  const pool = getSqlPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

async function listAppliedVersions(): Promise<string[]> {
  const pool = getSqlPool();
  const result = await pool.query<{ version: string }>(
    "SELECT version FROM _schema_migrations ORDER BY version ASC",
  );
  return result.rows.map((row) => row.version);
}

async function applyPendingMigrations(): Promise<void> {
  await ensureMigrationsTable();
  const migrations = await discoverMigrations();
  const applied = new Set(await listAppliedVersions());
  const pending = migrations.filter((migration) => !applied.has(migration.version));

  if (pending.length === 0) {
    console.log("No pending migrations.");
    return;
  }

  const pool = getSqlPool();
  for (const migration of pending) {
    const sql = await readFile(migration.upPath, "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO _schema_migrations (version) VALUES ($1)", [
        migration.version,
      ]);
      await client.query("COMMIT");
      console.log(`Applied migration: ${migration.version}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}

async function rollbackLatestMigration(): Promise<void> {
  await ensureMigrationsTable();
  const applied = await listAppliedVersions();
  const latestVersion = applied.at(-1);

  if (!latestVersion) {
    console.log("No applied migrations to roll back.");
    return;
  }

  const downPath = path.join(MIGRATIONS_DIRECTORY, `${latestVersion}.down.sql`);
  const sql = await readFile(downPath, "utf8");
  const pool = getSqlPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(sql);
    await client.query("DELETE FROM _schema_migrations WHERE version = $1", [latestVersion]);
    await client.query("COMMIT");
    console.log(`Rolled back migration: ${latestVersion}`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function printMigrationStatus(): Promise<void> {
  await ensureMigrationsTable();
  const migrations = await discoverMigrations();
  const applied = new Set(await listAppliedVersions());

  for (const migration of migrations) {
    const state = applied.has(migration.version) ? "applied" : "pending";
    console.log(`[${state}] ${migration.version}`);
  }
}

async function main(): Promise<void> {
  const command = process.argv[2] ?? "status";
  try {
    if (command === "up") {
      await applyPendingMigrations();
    } else if (command === "down") {
      await rollbackLatestMigration();
    } else if (command === "status") {
      await printMigrationStatus();
    } else {
      throw new Error(
        `Unsupported migrate command: ${command}. Expected "up", "down", or "status".`,
      );
    }
  } finally {
    await closeDatabase();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
