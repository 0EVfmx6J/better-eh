import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pageCacheContentType } from "@better-eh/core/page-cache";
import { createSyncRequest } from "@better-eh/core/sync-crypto";
import { createServer } from "../src/server.ts";
import { SyncEncryptionService } from "../src/service/sync-encryption.service.ts";

type App = Awaited<ReturnType<typeof createServer>>;

const reader = "https://e-hentai.org/s/token/123-1";
const url = "/v1/page-cache";
const headers = { origin: "https://e-hentai.org", "content-type": pageCacheContentType };

function snapshot(title: string): Buffer {
  return Buffer.from(
    JSON.stringify({
      url: reader,
      page: { kind: "reader", title, image: "https://ehgt.org/page.png", index: 1, total: 1 },
    }),
  );
}

async function exchange(app: App, action: "get" | "put", bytes?: Uint8Array, pageHref = reader) {
  const code = app.get(SyncEncryptionService).exportPairingCode();
  const request = await createSyncRequest(code, { action, pageHref }, bytes);
  const response = await app.inject({ method: "POST", url, headers, payload: Buffer.from(request.body) });
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["content-type"], pageCacheContentType);
  return request.openResponseWithBytes(response.rawPayload);
}

test("页面缓存通过配对密钥读写，刷新后替换旧快照并跨重启保留", async () => {
  const directory = await mkdtemp(join(tmpdir(), "better-eh-page-cache-"));
  const db = join(directory, "sync.sqlite");
  let app: App | undefined;
  try {
    app = await createServer(db);
    const invalid = await app.inject({ method: "POST", url, headers, payload: "plain text" });
    assert.equal(invalid.statusCode, 401);
    assert.deepEqual((await exchange(app, "get")).data, { status: 404 });
    assert.deepEqual((await exchange(app, "put", snapshot("初次打开"))).data, { status: 200 });
    const catalog = Buffer.from(JSON.stringify({ page: { kind: "catalog" } }));
    assert.deepEqual((await exchange(app, "put", catalog)).data, { status: 400 });
    const updated = snapshot("手动刷新");
    assert.deepEqual((await exchange(app, "put", updated)).data, { status: 200 });
    await app.close();
    app = await createServer(db);
    const hit = await exchange(app, "get");
    assert.deepEqual(hit.data, { status: 200 });
    assert.deepEqual(Buffer.from(hit.bytes ?? []), updated);
    assert.deepEqual(
      await readFile(join(directory, "cache", "e-hentai.org", "gallery", "123", "reader", "1", "page.json")),
      updated,
    );
  } finally {
    await app?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("详情首页、缩略图批次和完整评论分别归档", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "better-eh-gallery-cache-"));
  const app = await createServer(join(directory, "sync.sqlite"));
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });
  const href = "https://e-hentai.org/g/123/token/";
  const thumbnail = { href: reader, index: 1, image: "https://ehgt.org/w/01/02/xyz.webp" };
  for (const [query, title] of [
    ["", "首页"],
    ["?p=1", "第二批"],
    ["?hc=1", "完整评论"],
  ] as const) {
    const url = href + query;
    const page = { kind: "gallery", href, title, pages: 2, tags: [], thumbnails: [thumbnail] };
    const bytes = Buffer.from(JSON.stringify({ url, page }));
    assert.deepEqual((await exchange(app, "put", bytes, url)).data, { status: 200 });
    const hit = await exchange(app, "get", undefined, url);
    assert.equal(JSON.parse(Buffer.from(hit.bytes ?? []).toString()).page.title, title);
  }
  const root = join(directory, "cache", "e-hentai.org", "gallery", "123");
  const manifest = JSON.parse(await readFile(join(root, "thumbnails", "1", "page.json"), "utf8"));
  assert.deepEqual(manifest.thumbnails, [{ ...thumbnail, imageKey: "w-01_02_xyz-webp" }]);
  const batch = JSON.parse(await readFile(join(root, "thumbnails", "2", "page.json"), "utf8"));
  assert.equal(batch.page.thumbnails[0].imageKey, manifest.thumbnails[0].imageKey);
  assert.equal(JSON.parse(await readFile(join(root, "gallery.json"), "utf8")).page.title, "首页");
  assert.equal(JSON.parse(await readFile(join(root, "gallery-hc1.json"), "utf8")).page.title, "完整评论");
});
