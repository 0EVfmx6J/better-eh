import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { link, mkdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setImmediate } from "node:timers/promises";
import Database from "better-sqlite3";
import { ZipFile } from "yazl";
import type { CacheService } from "../service/cache.service.ts";
import type { BackupJob, CacheSnapshot } from "../types/backup.ts";

async function snapshot(job: BackupJob, { entries, db, directory }: CacheSnapshot) {
  job.total = entries.size;
  const files = [];
  for (const [key, { name, size, writtenAt }] of entries) {
    job.signal.throwIfAborted();
    const dest = join(job.root, "files", name);
    await mkdir(dirname(dest), { recursive: true, mode: 0o700 });
    await link(join(directory, name), dest);
    files.push({ key, name, size, writtenAt });
    job.done++;
  }
  // 正常缓存写入通过 rename 替换，硬链接保留打包开始时的文件。
  await db.backup(join(job.root, "snapshot.sqlite"));
  return files;
}

async function* rows(db: Database.Database, files: Awaited<ReturnType<typeof snapshot>>, job: BackupJob) {
  const tables = {
    record:
      "SELECT site,collection,key,value,revision,deleted_revision AS deletedRevision,progress_at AS progressAt FROM records ORDER BY site,revision",
    receipt: "SELECT site,id,status FROM receipts",
    cover: "SELECT gallery,key FROM cache_covers",
  };
  const covers = new Set(files.filter((file) => file.key.includes("/cover/")).map((file) => file.key));
  yield JSON.stringify({ format: "better-eh", version: 1, files: files.length }) + "\n";
  let count = 0;
  for (const [type, sql] of Object.entries(tables)) {
    for (const row of db.prepare(sql).iterate()) {
      job.signal.throwIfAborted();
      if (
        type === "cover" &&
        (!row || typeof row !== "object" || !("key" in row) || typeof row.key !== "string" || !covers.has(row.key))
      ) {
        continue;
      }
      yield JSON.stringify({ type, row }) + "\n";
      if (++count % 256 === 0) {
        await setImmediate();
      }
    }
  }
  yield JSON.stringify({ type: "end", count }) + "\n";
}

async function addCache(
  zip: ZipFile,
  db: Database.Database,
  files: Awaited<ReturnType<typeof snapshot>>,
  job: BackupJob,
) {
  const lookup = db.prepare<
    [string],
    {
      /**
       * 文件摘要。
       */
      digest: string;
      /**
       * 缩略图页码。
       */
      indexes: string | null;
    }
  >("SELECT digest,indexes FROM cache_files WHERE key=?");
  let count = 0;
  for (const { key, name, size, writtenAt } of files) {
    if (++count % 512 === 0) {
      await setImmediate();
    }
    job.signal.throwIfAborted();
    const item = lookup.get(key);
    const fileComment = JSON.stringify({
      writtenAt,
      digest: item?.digest,
      indexes: item?.indexes ? JSON.parse(item.indexes) : null,
    });
    zip.addReadStreamLazy(
      "cache/" + name,
      { size, compress: false, mtime: new Date(writtenAt), fileComment },
      (start) => {
        const hash = createHash("sha256");
        const input = createReadStream(join(job.root, "files", name), { signal: job.signal });
        input.on("error", (err) => zip.emit("error", err));
        input.on("data", (chunk) => {
          hash.update(chunk);
          job.done += chunk.length;
        });
        input.on("end", () => {
          if (item && item.digest !== hash.digest("hex")) {
            zip.emit("error", new Error("Cache digest mismatch"));
          }
        });
        start(null, input);
      },
    );
  }
}

/**
 * 逐个读取快照中的资源，ZIP64 支持大于 4 GiB 或超过 65535 个文件的备份。
 *
 * @param cache 缓存服务。
 * @param job 导出进度。
 * @return 操作结束时完成。
 */
export async function exportData(cache: CacheService, job: BackupJob) {
  const files = await cache.withSnapshot(snapshot.bind(null, job));
  job.phase = "pack";
  job.done = 0;
  job.total = files.reduce((sum, file) => sum + file.size, 0);
  const db = new Database(join(job.root, "snapshot.sqlite"), { readonly: true });
  const target = join(job.root, "backup.zip");
  const zip = new ZipFile();
  const output = createWriteStream(target, { flags: "wx", mode: 0o600 });
  zip.on("error", (error) => output.destroy(error));
  const records = Readable.from(rows(db, files, job));
  records.on("error", (error) => output.destroy(error));
  try {
    zip.addReadStreamLazy("better-eh.ndjson", { compress: false, forceZip64Format: true }, (start) =>
      start(null, records),
    );
    const completion = pipeline(zip.outputStream, output, { signal: job.signal });
    void completion.catch(() => undefined);
    await addCache(zip, db, files, job);
    zip.end({ forceZip64Format: true, comment: "Better EH 1" });
    await completion;
    job.total = (await stat(target)).size;
    job.done = 0;
    job.phase = "download";
  } finally {
    records.destroy();
    output.destroy();
    db.close();
  }
}
