import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bookCheckBatchSize, pageCacheContentType } from "@better-eh/core/page-cache";
import { createSyncRequest } from "@better-eh/core/sync-crypto";
import { createServer } from "../src/server.ts";
import { CacheService } from "../src/service/cache.service.ts";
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

function digest(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

function checkBook(app: App, items: object[]) {
  return bookRequest(app, { action: "check", items });
}

async function bookRequest(app: App, payload: object) {
  const code = app.get(SyncEncryptionService).exportPairingCode();
  const request = await createSyncRequest(code, payload);
  const response = await app.inject({
    method: "POST",
    url: "/v1/book-cache",
    headers,
    payload: Buffer.from(request.body),
  });
  assert.equal(response.statusCode, 200);
  const result = await request.openResponse(response.rawPayload);
  assert.ok(result && typeof result === "object" && "status" in result);
  return result;
}

test("整本校验读取磁盘，识别丢失的清单、损坏的图片和已补齐的页面", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "better-eh-book-check-"));
  const app = await createServer(join(directory, "sync.sqlite"));
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });
  const cache = app.get(CacheService);
  const href = "https://e-hentai.org/g/123/token/";
  const root = join(directory, "cache", "e-hentai.org", "gallery", "123");
  const manifestPath = join(root, "thumbnails", "1", "page.json");
  const imagePath = join(root, "reader", "1", "frame.png");
  const photo = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]);
  const page = { kind: "gallery", href, title: "整本", pages: 1, tags: [], thumbnails: [{ href: reader, index: 1 }] };
  const detail = Buffer.from(JSON.stringify({ url: href, page }));
  const resource = { kind: "reader", site: "e-hentai.org", pageHref: reader } as const;
  assert.equal(await cache.putPage(href, detail), 200);
  assert.equal(await cache.put({ ...resource, imageKey: "frame" }, photo), 200);
  const manifest = digest(await readFile(manifestPath));
  const items = [
    {
      resource: { kind: "page", pageHref: href },
      digest: digest(await readFile(join(root, "gallery.json"))),
      manifest,
    },
    { resource, digest: digest(photo) },
    { resource: { kind: "page", pageHref: reader }, digest: digest(snapshot("正文")) },
  ];
  const before = await checkBook(app, items);
  assert.ok("revision" in before && "missing" in before);
  assert.deepEqual(before.missing, [2]);
  await unlink(manifestPath);
  await writeFile(imagePath, Buffer.concat([photo.subarray(0, 8), Buffer.from([2])]));
  assert.equal(await cache.putPage(reader, snapshot("正文")), 200);
  const damaged = await checkBook(app, items);
  assert.ok("revision" in damaged && "missing" in damaged);
  assert.notEqual(damaged.revision, before.revision);
  assert.deepEqual(damaged.missing, [0, 1]);
  assert.equal(await cache.putPage(href, detail), 200);
  assert.equal(await cache.put({ ...resource, imageKey: "frame" }, photo, true), 200);
  const after = await checkBook(app, items);
  assert.ok("missing" in after);
  assert.deepEqual(after.missing, []);
});

test("整本校验要求配对密文，限制批次并拒绝无效的资源定位", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "better-eh-book-request-"));
  const app = await createServer(join(directory, "sync.sqlite"));
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });
  const plain = await app.inject({ method: "POST", url: "/v1/book-cache", headers, payload: "plain" });
  assert.equal(plain.statusCode, 401);
  const item = { resource: { kind: "page", pageHref: reader }, digest: digest(snapshot("正文")) };
  assert.equal((await checkBook(app, Array(bookCheckBatchSize + 1).fill(item))).status, 400);
  assert.equal((await checkBook(app, [{ ...item, digest: "invalid" }])).status, 400);
  assert.equal(
    (await checkBook(app, [{ ...item, resource: { kind: "page", pageHref: "https://example.org/" } }])).status,
    400,
  );
  const wrongSite = { kind: "reader", site: "nhentai.net", pageHref: reader };
  assert.equal((await checkBook(app, [{ ...item, resource: wrongSite }])).status, 400);
});

const galleryHref = "https://e-hentai.org/g/123/token/";
const site = "e-hentai.org";
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]);

async function inventory(app: App, scope = "all", href = galleryHref) {
  const result = await bookRequest(app, { action: "inventory", galleryHref: href, scope });
  assert.equal(result.status, 200);
  assert.ok("inventory" in result && result.inventory && typeof result.inventory === "object");
  return result.inventory;
}

async function addReaders(app: App, indexes: number[]) {
  for (const index of indexes) {
    const pageHref = `https://${site}/s/key/123-${index}`;
    const page = { kind: "reader", title: "阅读", image: "https://ehgt.org/frame.png", index, total: 4 };
    const data = Buffer.from(JSON.stringify({ url: pageHref, page }));
    assert.deepEqual((await exchange(app, "put", data, pageHref)).data, { status: 200 });
    assert.equal(await app.get(CacheService).put({ kind: "reader", site, pageHref, imageKey: "frame" }, png), 200);
  }
}

test("两台设备的跳页缓存按站点和页码合并，重启后排除丢失与同长度损坏的文件", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "better-eh-inventory-"));
  const db = join(directory, "sync.sqlite");
  let app = await createServer(db);
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });
  await addReaders(app, [1, 3]);
  await addReaders(app, [2, 3, 4]);
  const all = {
    pages: 4,
    batches: 0,
    hasCover: false,
    cover: false,
    details: [],
    thumbnails: [],
    readers: [1, 2, 3, 4],
    images: [1, 2, 3, 4],
  };
  assert.deepEqual(await inventory(app), all);
  assert.deepEqual(await inventory(app, "pages"), { ...all, images: [] });
  assert.deepEqual(await inventory(app, "images"), { ...all, pages: 0, readers: [] });
  assert.deepEqual(await inventory(app, "all", "https://exhentai.org/g/123/token/"), {
    ...all,
    pages: 0,
    readers: [],
    images: [],
  });
  await app.close();
  const root = join(directory, "cache", site, "gallery", "123", "reader");
  await unlink(join(root, "2", "page.json"));
  await writeFile(join(root, "3", "frame.png"), Buffer.concat([png.subarray(0, 8), Buffer.from([2])]));
  app = await createServer(db);
  assert.deepEqual(await inventory(app), { ...all, readers: [1, 3, 4], images: [1, 2, 4] });
  await unlink(join(root, "1", "frame.png"));
  assert.deepEqual(await inventory(app), { ...all, readers: [1, 3, 4], images: [2, 4] });
  for (const href of [reader, galleryHref + "?p=1", galleryHref + "?hc=1", "https://example.org/g/123/"]) {
    assert.equal((await bookRequest(app, { action: "inventory", galleryHref: href, scope: "all" })).status, 400);
  }
  assert.equal((await bookRequest(app, { action: "inventory", galleryHref, scope: "invalid" })).status, 400);
});

test("仅同步图片时持久化经校验的拼图覆盖页和封面归属，兼容已有详情快照", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "better-eh-sprites-"));
  const db = join(directory, "sync.sqlite");
  let app = await createServer(db);
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });
  const cache = app.get(CacheService);
  const cover = { kind: "cover", site, imageKey: "w-cover-png" } as const;
  const sprite = { kind: "thumbnail", site, pageHref: galleryHref, imageKey: "w-sprite-png" } as const;
  assert.equal(await cache.put(cover, png), 200);
  assert.equal(await cache.put(sprite, png), 200);
  const items = [
    { resource: { ...cover, galleryHref }, digest: digest(png) },
    { resource: { ...sprite, indexes: [2, 1, 2] }, digest: digest(png) },
  ];
  assert.equal((await checkBook(app, items)).status, 200);
  await app.close();
  app = await createServer(db);
  const expected = {
    pages: 0,
    batches: 0,
    hasCover: true,
    cover: true,
    details: [],
    thumbnails: [1, 2],
    readers: [],
    images: [],
  };
  assert.deepEqual(await inventory(app, "images"), expected);
  const thumbnails = [1, 2].map((index) => ({
    index,
    href: `https://${site}/s/xxx/123-${index}`,
    image: "https://ehgt.org/w/sprite.png",
  }));
  const page = {
    kind: "gallery",
    href: galleryHref,
    title: "整本",
    pages: 2,
    tags: [],
    thumbnails,
    cover: "https://ehgt.org/w/cover.png",
  };
  const bytes = Buffer.from(JSON.stringify({ url: galleryHref, page }));
  assert.deepEqual((await exchange(app, "put", bytes, galleryHref)).data, { status: 200 });
  assert.deepEqual(await inventory(app), { ...expected, pages: 2, batches: 1, details: [1] });
  await unlink(join(directory, "cache", site, "gallery", "123", "thumbnails", "1", "page.json"));
  assert.deepEqual(await inventory(app), expected);
  const wrong = { resource: { ...cover, galleryHref: "https://nhentai.net/g/123/" }, digest: digest(png) };
  assert.equal((await checkBook(app, [wrong])).status, 400);
});

test("清除整本要求有效版本，保留其他站点和共享封面，重启后仍生效", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "better-eh-clear-"));
  const db = join(directory, "sync.sqlite");
  let app = await createServer(db);
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });
  const cache = app.get(CacheService);
  const cover = { kind: "cover", site, imageKey: "w-cover-png" } as const;
  const other = galleryHref.replace("123", "456");
  const ex = {
    kind: "reader",
    site: "exhentai.org",
    pageHref: reader.replace(site, "exhentai.org"),
    imageKey: "frame",
  } as const;
  assert.equal(await cache.put(cover, png), 200);
  assert.equal(await cache.put(ex, png), 200);
  const page = {
    kind: "gallery",
    href: galleryHref,
    title: "测试",
    tags: [],
    thumbnails: [],
    pages: 1,
    cover: "https://ehgt.org/w/cover.png",
  };
  assert.equal(await cache.putPage(galleryHref, Buffer.from(JSON.stringify({ url: galleryHref, page }))), 200);
  await checkBook(app, [{ resource: { ...cover, galleryHref: other }, digest: digest(png) }]);
  const clear = async (scope: string, href = galleryHref) => {
    const info = await bookRequest(app, { action: "inventory", scope, galleryHref: href });
    assert.ok("revision" in info);
    return { action: "clear", scope, galleryHref: href, revision: info.revision };
  };
  const stale = await clear("all");
  await addReaders(app, [1]);
  assert.equal((await bookRequest(app, stale)).status, 409);
  assert.equal((await bookRequest(app, { ...stale, galleryHref: reader })).status, 400);
  const images = await clear("images");
  assert.deepEqual(await bookRequest(app, images), { status: 200, cleared: true });
  assert.equal((await bookRequest(app, images)).status, 409);
  assert.ok(await cache.getPage(reader));
  assert.ok(await cache.get(cover));
  assert.equal(await cache.get({ kind: "reader", site, pageHref: reader }), undefined);
  assert.equal((await bookRequest(app, await clear("pages"))).status, 200);
  assert.equal((await bookRequest(app, await clear("all", other))).status, 200);
  await app.close();
  app = await createServer(db);
  assert.equal(await app.get(CacheService).getPage(reader), undefined);
  assert.equal(await app.get(CacheService).get(cover), undefined);
  assert.ok(await app.get(CacheService).get(ex));
});
