import { createHash } from "node:crypto";
import { mkdir, readFile, utimes, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { crc32 } from "node:zlib";
import Database from "better-sqlite3";
import { openPromise, type Entry, type ZipFile } from "yauzl";
import { z } from "zod";
import { cachedImageExtension, maxCachedImageBytes } from "@better-eh/core/image-cache";
import { decodeCachedPage, maxCachedPageBytes } from "@better-eh/core/page-cache";
import { backupRecordSchema } from "../dto/sync-request.ts";
import { cacheFileKey, pageCachePath } from "../service/cache-path.ts";
import { siteHosts } from "../sites.ts";
import type { BackupJob } from "../types/backup.ts";

const receipt = z.object({ site: z.enum(siteHosts), id: z.uuid(), status: z.enum(["applied", "conflict"]) });
const meta = z.object({
  writtenAt: z.number().nonnegative().max(8640000000000000),
  digest: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  indexes: z.array(z.int().positive().max(999999999)).max(4096).nullable(),
});
const invalid = () => new Error("Invalid Better EH archive");

function createWriter(db: Database.Database) {
  const saveRecord = db.prepare(
    "INSERT INTO records(site,collection,key,value,revision,deleted_revision,progress_at) VALUES(?,?,?,?,?,?,?)",
  );
  const saveReceipt = db.prepare("INSERT INTO receipts(site,id,status) VALUES(?,?,?)");
  const saveCover = db.prepare("INSERT INTO links(gallery,key) VALUES(?,?)");
  let count = 0;
  let files = -1;
  let ended = false;
  return {
    add(line: string) {
      const data = JSON.parse(line);
      if (ended) {
        throw invalid();
      }
      if (files < 0) {
        if (data.format !== "better-eh" || data.version !== 1) {
          throw invalid();
        }
        files = z.int().nonnegative().parse(data.files);
        return;
      }
      const row = data.row;
      if (data.type === "record") {
        const item = backupRecordSchema.parse({ ...row, entry: row.value === null ? null : JSON.parse(row.value) });
        saveRecord.run(
          item.site,
          item.collection,
          item.key,
          item.entry ? JSON.stringify(item.entry) : null,
          item.revision,
          item.deletedRevision,
          item.progressAt,
        );
      } else if (data.type === "receipt") {
        const { site, id, status } = receipt.parse(row);
        saveReceipt.run(site, id, status);
      } else if (data.type === "cover") {
        const { gallery, key } = z.object({ gallery: z.string(), key: z.string() }).parse(row);
        if (
          !cacheFileKey(gallery + "/gallery.json") ||
          !key.startsWith(gallery.split("/")[0] + "/cover/") ||
          cacheFileKey(key + ".png") !== key
        ) {
          throw invalid();
        }
        saveCover.run(gallery, key);
      } else if (data.type === "end" && data.count === count) {
        ended = true;
        return;
      } else {
        throw invalid();
      }
      count++;
    },
    finish() {
      if (!ended) {
        throw invalid();
      }
      return files;
    },
  };
}

async function* chunks(zip: ZipFile, entry: Entry, job: BackupJob) {
  // 本格式使用 STORE，拒绝压缩炸弹或伪造的长度。
  if (entry.isEncrypted() || entry.compressionMethod !== 0 || entry.uncompressedSize !== entry.compressedSize) {
    throw invalid();
  }
  let crc = 0;
  let size = 0;
  const stream = await zip.openReadStreamPromise(entry);
  for await (const chunk of stream) {
    job.signal.throwIfAborted();
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > entry.uncompressedSize) {
      throw invalid();
    }
    crc = crc32(bytes, crc);
    job.done += bytes.length;
    if (job.done > job.total) {
      throw invalid();
    }
    yield bytes;
  }
  if (crc !== entry.crc32 || size !== entry.uncompressedSize) {
    throw invalid();
  }
}

async function readRecords(zip: ZipFile, entry: Entry, job: BackupJob, db: Database.Database) {
  if (entry.fileName !== "better-eh.ndjson") {
    throw invalid();
  }
  const writer = createWriter(db);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let pending = "";
  for await (const chunk of chunks(zip, entry, job)) {
    const lines = (pending + decoder.decode(chunk, { stream: true })).split("\n");
    pending = lines.pop() ?? "";
    if (pending.length > 16 * 1024 * 1024) {
      throw invalid();
    }
    for (const line of lines) {
      writer.add(line);
    }
    await setImmediate();
  }
  if (pending + decoder.decode()) {
    throw invalid();
  }
  return writer.finish();
}

function validatePage(name: string, bytes: Buffer) {
  const snapshot = decodeCachedPage(bytes);
  if (snapshot) {
    const path = pageCachePath(snapshot.url);
    if (
      path?.name !== name ||
      (snapshot.page.kind === "reader" ? snapshot.page.index !== path.address.page : Boolean(path.address.page))
    ) {
      throw invalid();
    }
  } else {
    const data = JSON.parse(bytes.toString());
    if (
      typeof data.url !== "string" ||
      pageCachePath(data.url)?.thumbnails !== name ||
      !Array.isArray(data.thumbnails)
    ) {
      throw invalid();
    }
  }
}

async function readAsset(zip: ZipFile, entry: Entry, job: BackupJob, db: Database.Database) {
  const name = entry.fileName.slice(6);
  const key = cacheFileKey(name);
  const page = name.endsWith(".json");
  if (
    !key ||
    !entry.fileName.startsWith("cache/") ||
    !entry.uncompressedSize ||
    entry.uncompressedSize > (page ? maxCachedPageBytes : maxCachedImageBytes)
  ) {
    throw invalid();
  }
  const info = meta.parse(JSON.parse(entry.fileComment));
  const parts = [];
  for await (const part of chunks(zip, entry, job)) {
    parts.push(part);
  }
  const bytes = Buffer.concat(parts);
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (info.digest && digest !== info.digest) {
    throw invalid();
  }
  if (page) {
    validatePage(name, bytes);
  } else if (!name.endsWith("." + cachedImageExtension(bytes))) {
    throw invalid();
  }
  const path = join(job.root, "files", name);
  db.prepare("INSERT INTO cache_files(key,digest,indexes) VALUES(?,?,?)").run(
    key,
    digest,
    info.indexes ? JSON.stringify(info.indexes) : null,
  );
  db.prepare("INSERT INTO paths(key,name,size) VALUES(?,?,?)").run(key, name, bytes.length);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, bytes, { mode: 0o600, flag: "wx" });
  await utimes(path, info.writtenAt / 1000, info.writtenAt / 1000);
}

async function populate(job: BackupJob, db: Database.Database, maxBytes: number) {
  const zip = await openPromise(join(job.root, "backup.zip"), { autoClose: false, strictFileNames: true });
  try {
    let remaining = -1;
    let size = 0;
    for await (const entry of zip.eachEntry()) {
      job.signal.throwIfAborted();
      if (remaining < 0) {
        remaining = await readRecords(zip, entry, job, db);
        if (remaining + 1 !== zip.entryCount) {
          throw invalid();
        }
      } else {
        size += entry.uncompressedSize;
        if (size > maxBytes || remaining-- === 0) {
          throw invalid();
        }
        await readAsset(zip, entry, job, db);
      }
    }
    if (remaining !== 0) {
      throw invalid();
    }
  } finally {
    zip.close();
  }
}

/**
 * 临时库只接受经过字段、站点、文件名和校验和验证的业务数据。
 *
 * @param job 导入进度。
 * @param maxBytes 缓存上限。
 * @return 操作结束时完成。
 */
export async function validateArchive(job: BackupJob, maxBytes: number) {
  const schema = await readFile(new URL("../../../schema.sql", import.meta.url), "utf8");
  const db = new Database(join(job.root, "incoming.sqlite"));
  try {
    db.exec(schema);
    db.exec(
      "CREATE TABLE links(gallery TEXT PRIMARY KEY,key TEXT); CREATE TABLE paths(key TEXT PRIMARY KEY,name TEXT,size INTEGER); BEGIN",
    );
    await populate(job, db, maxBytes);
    db.exec("INSERT INTO cache_covers SELECT * FROM links; COMMIT");
  } finally {
    db.close();
  }
}
