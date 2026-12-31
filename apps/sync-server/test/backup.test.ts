import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { createSyncRequest, syncContentType } from "@better-eh/core/sync-crypto";
import { createServer } from "../src/server.ts";
import { CacheService } from "../src/service/cache.service.ts";
import { SyncEncryptionService } from "../src/service/sync-encryption.service.ts";
import { SyncService } from "../src/service/sync.service.ts";

type App = Awaited<ReturnType<typeof createServer>>;
const site = "e-hentai.org";
const origin = "https://" + site;
const url = "/v1/backup";
const headers = { origin, "content-type": syncContentType };
const pageHref = origin + "/s/key/123-1";
const resource = { kind: "reader", site, pageHref, imageKey: "frame" } as const;
const image = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(2200000, 11)]);

function api(app: App) {
  const code = app.get(SyncEncryptionService).exportPairingCode();
  async function call(command: object, bytes?: Uint8Array) {
    const packet = await createSyncRequest(code, command, bytes);
    const result = await app.inject({ method: "POST", url, headers, payload: Buffer.from(packet.body) });
    assert.equal(result.statusCode, 200);
    const response = await packet.openResponseWithBytes(result.rawPayload);
    return Object.assign(response.data as Record<string, string | number>, { bytes: response.bytes });
  }
  async function wait(id: string, phase: string) {
    for (let n = 0; n < 200; n++) {
      const info = await call({ action: "status", id });
      if (info.phase === phase) {
        return Number(info.total);
      }
      assert.notEqual(info.phase, "failed");
      await setTimeout(10);
    }
    throw new Error("Backup timed out");
  }
  return {
    call,
    async download() {
      const { id } = await call({ action: "export" });
      assert.ok(typeof id === "string");
      const total = await wait(id, "download");
      const parts = [];
      for (let offset = 0; offset < total;) {
        const { bytes } = await call({ action: "read", id, offset });
        assert.ok(bytes?.length);
        parts.push(Buffer.from(bytes));
        offset += bytes.length;
      }
      await call({ action: "close", id });
      return Buffer.concat(parts);
    },
    async upload(data: Buffer, mode: string, phase = "done") {
      const { id } = await call({ action: "import", size: data.length, mode });
      assert.ok(typeof id === "string");
      assert.equal((await call({ action: "write", id, offset: 2 }, data.subarray(0, 8))).status, 400);
      for (let offset = 0; offset < data.length; offset += 1000000) {
        assert.equal(
          (await call({ action: "write", id, offset }, data.subarray(offset, offset + 1000000))).status,
          200,
        );
      }
      await call({ action: "finish", id });
      await wait(id, phase);
      await call({ action: "close", id });
    },
  };
}

function sync(app: App, term?: string, cursor = 0, host: "e-hentai.org" | "exhentai.org" = site) {
  return app.get(SyncService).synchronize({
    site: host,
    cursor,
    changes: term ? [{ type: "put-search", term, baseRevision: cursor, id: randomUUID(), searchedAt: Date.now() }] : [],
  });
}

test("加密 ZIP64 分块跨服务合并与覆盖，保留配对、站点隔离和增量游标", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "better-eh-backup-"));
  const source = await createServer(join(root, "source", "db"));
  const path = join(root, "target", "db");
  let target = await createServer(path);
  t.after(async () => {
    await source.close();
    await target.close();
    await rm(root, { recursive: true, force: true });
  });
  const href = await seed(source);
  const backup = await api(source).download();
  assert.equal(backup.toString("ascii", 0, 2), "PK");
  assert.ok(backup.length > image.length);
  const code = target.get(SyncEncryptionService).exportPairingCode();
  sync(target, "local");
  const other = Buffer.from(image.subarray(0, 32));
  await target.get(CacheService).put(resource, other);
  await api(target).upload(backup, "merge");
  assert.deepEqual(
    sync(target)?.records.map((r) => r.key),
    ["local", "cloud"],
  );
  assert.deepEqual((await target.get(CacheService).get(resource))?.bytes, other);
  const cursor = sync(target)?.cursor;
  await api(target).upload(backup, "replace");
  assert.equal(sync(target, undefined, cursor)?.records.find((r) => r.key === "local")?.entry, null);
  assert.deepEqual(
    sync(target)
      ?.records.filter((r) => r.entry)
      .map((r) => r.key),
    ["cloud"],
  );
  assert.equal(sync(target, undefined, 0, "exhentai.org")?.records[0]?.key, "mountain");
  assert.deepEqual((await target.get(CacheService).get(resource))?.bytes, image);
  assert.ok(await target.get(CacheService).getPage(href));
  await target.close();
  target = await createServer(path);
  assert.equal(target.get(SyncEncryptionService).exportPairingCode(), code);
  assert.deepEqual((await target.get(CacheService).get(resource))?.bytes, image);
});

test("拒绝未配对请求和损坏的备份，失败或取消不会清除原库", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "better-eh-archive-"));
  const app = await createServer(join(root, "db"));
  t.after(async () => {
    await app.close();
    await rm(root, { recursive: true, force: true });
  });
  assert.equal((await app.inject({ method: "POST", url, headers, payload: "plain" })).statusCode, 401);
  const client = api(app);
  const { id } = await client.call({ action: "import", mode: "replace", size: 123 });
  assert.equal((await client.call({ action: "export" })).status, 409);
  await client.call({ action: "close", id });
  const bytes = await client.download();
  sync(app, "kept");
  const position = bytes.indexOf("format");
  bytes.fill(0, position, position + 4);
  await client.upload(bytes, "replace", "failed");
  assert.equal(sync(app)?.records[0]?.key, "kept");
});

async function seed(source: App) {
  const cache = source.get(CacheService);
  const href = origin + "/g/123/key/";
  const page = {
    kind: "gallery",
    title: "sample",
    href,
    pages: 1,
    tags: [],
    thumbnails: [{ href: pageHref, index: 1 }],
  };
  assert.equal(await cache.putPage(href, Buffer.from(JSON.stringify({ url: href, page }))), 200);
  assert.equal(await cache.put(resource, image), 200);
  sync(source, "cloud");
  sync(source, "mountain", 0, "exhentai.org");
  return href;
}

test("导入中断且数据库未提交时，启动先恢复切换前的目录", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "better-eh-interrupted-"));
  const path = join(root, "db");
  let app = await createServer(path);
  t.after(async () => {
    await app.close();
    await rm(root, { recursive: true, force: true });
  });
  const original = image.subarray(0, 32);
  assert.equal(await app.get(CacheService).put(resource, original), 200);
  await app.close();
  const directory = join(root, "cache");
  const task = join(directory, ".better-eh-transfer", randomUUID());
  await mkdir(join(task, "old"), { recursive: true });
  await mkdir(join(task, "files"), { recursive: true });
  await rename(join(directory, site), join(task, "old", site));
  await mkdir(join(directory, site));
  app = await createServer(path);
  assert.deepEqual((await app.get(CacheService).get(resource))?.bytes, original);
});
