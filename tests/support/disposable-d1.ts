import type { D1Database } from '@cloudflare/workers-types';
import { readFile, readdir } from 'node:fs/promises';
import { getPlatformProxy } from 'wrangler';

export async function openDisposableD1(beforeMigration?: (db: D1Database, filename: string) => Promise<void>) {
  const platform = await getPlatformProxy<{ DB: D1Database }>({ persist: false });
  const db = platform.env.DB;
  const directory = new URL('../../migrations/', import.meta.url);
  try {
    const migrations = (await readdir(directory)).filter((file) => file.endsWith('.sql')).sort();
    for (const file of migrations) {
      await beforeMigration?.(db, file);
      const sql = await readFile(new URL(file, directory), 'utf8');
      await db.batch(sql.split('--> statement-breakpoint').map((statement) => db.prepare(statement.trim())));
    }
    return { db, dispose: platform.dispose };
  } catch (error) {
    await platform.dispose();
    throw error;
  }
}
