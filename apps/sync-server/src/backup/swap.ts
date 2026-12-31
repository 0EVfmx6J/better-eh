import { existsSync } from "node:fs";
import { link, mkdir, readdir, rename, rm, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type Database from "better-sqlite3";
import { siteHosts } from "../sites.ts";
import type { BackupJob, CacheSnapshot } from "../types/backup.ts";
import { applyBackup } from "./merge.ts";

async function rollback(root: string, directory: string) {
  for (const site of siteHosts) {
    const old = join(root, "old", site);
    const live = join(directory, site);
    if (existsSync(old) || existsSync(old + ".empty")) {
      if (existsSync(live)) {
        await rename(live, join(root, "files", site));
      }
      if (existsSync(old)) {
        await rename(old, live);
      }
    }
  }
  await rm(join(root, "old"), { recursive: true });
}

/**
 * 进程中断后先检查数据库事务的标记，再决定是否恢复上一次目录。
 *
 * @param directory 缓存目录。
 * @param db 业务数据库。
 * @return 操作结束时完成。
 */
export async function recoverTransfers(directory: string, db: Database.Database) {
  const temp = join(directory, ".better-eh-transfer");
  await mkdir(temp, { recursive: true, mode: 0o700 });
  const state = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='backup_state'").get();
  const committed = state && db.prepare("SELECT id FROM backup_state WHERE singleton=1").pluck().get();
  for (const id of await readdir(temp)) {
    if (!/^[a-f0-9-]{36}$/.test(id)) {
      continue;
    }
    const root = join(temp, id);
    if (committed !== id && existsSync(join(root, "old"))) {
      await rollback(root, directory);
    }
    await rm(root, { recursive: true, force: true });
  }
}

async function retainExisting(job: BackupJob, { db, entries, directory, maxBytes }: CacheSnapshot) {
  const file = db.prepare<
    [string],
    {
      /**
       * 文件名。
       */
      name: string;
      /**
       * 文件大小。
       */
      size: number;
    }
  >("SELECT name,size FROM incoming.paths WHERE key=?");
  let size = Number(db.prepare("SELECT coalesce(sum(size),0) FROM incoming.paths").pluck().get());
  job.total = entries.size;
  for (const [key, existing] of entries) {
    job.signal.throwIfAborted();
    const incoming = file.get(key);
    if (incoming) {
      await unlink(join(job.root, "files", incoming.name));
    }
    const target = join(job.root, "files", existing.name);
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await link(join(directory, existing.name), target);
    size += existing.size - (incoming?.size ?? 0);
    job.done++;
  }
  if (size > maxBytes) {
    throw new Error("Cache capacity exceeded");
  }
}

async function swap(job: BackupJob, { directory, db }: CacheSnapshot) {
  const old = join(job.root, "old");
  await mkdir(old, { mode: 0o700 });
  try {
    for (const site of siteHosts) {
      const live = join(directory, site);
      const incoming = join(job.root, "files", site);
      if (existsSync(live)) {
        await rename(live, join(old, site));
      } else {
        await writeFile(join(old, site + ".empty"), "");
      }
      if (existsSync(incoming)) {
        await rename(incoming, live);
      }
    }
    applyBackup(db, job.id, job.mode === "replace");
  } catch (error) {
    await rollback(job.root, directory);
    throw error;
  }
}

/**
 * 缓存根目录可能是挂载点，只在同一文件系统内按站点替换子目录。
 *
 * @param job 导入进度。
 * @param snapshot 当前缓存清单。
 * @return 操作结束时完成。
 */
export async function installArchive(job: BackupJob, snapshot: CacheSnapshot) {
  const { db } = snapshot;
  db.prepare("ATTACH DATABASE ? AS incoming").run(join(job.root, "incoming.sqlite"));
  try {
    if (job.mode === "merge") {
      await retainExisting(job, snapshot);
    }
    job.signal.throwIfAborted();
    job.phase = "apply";
    job.done = 0;
    job.total = 0;
    await swap(job, snapshot);
  } finally {
    db.exec("DETACH DATABASE incoming");
  }
}
