import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { SyncChange, SyncEnvelope, SyncResponse, SyncScope } from "@better-eh/core";
import { createSyncRequest, syncContentType } from "@better-eh/core/sync-crypto";
import { createServer } from "../src/server.ts";
import { SyncEncryptionService } from "../src/service/sync-encryption.service.ts";

const site = "e-hentai.org";
const origin = `https://${site}`;
const gallery = { href: `${origin}/g/123/example/`, title: "示例画廊", pages: 20 };
const progress = { href: `${origin}/s/example/123-12`, index: 12 };

async function session(path = ":memory:") {
  const app = await createServer(path);
  const pairingCode = app.get(SyncEncryptionService).exportPairingCode();
  const desktop = { pairingCode };
  const phone = { pairingCode };

  async function request(
    connection: typeof desktop,
    cursor: number,
    changes: SyncChange[],
    hostname = site,
    scope?: SyncScope,
  ) {
    const packet = await createSyncRequest(connection.pairingCode, { site: hostname, cursor, changes, scope });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync",
      headers: { origin, "content-type": syncContentType },
      payload: Buffer.from(packet.body),
    });
    return { response, packet };
  }

  async function sync(
    connection: typeof desktop,
    cursor = 0,
    changes: SyncChange[] = [],
    hostname = site,
    scope?: SyncScope,
  ) {
    const { response, packet } = await request(connection, cursor, changes, hostname, scope);
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers["content-type"], syncContentType);
    const envelope = (await packet.openResponse(response.rawPayload)) as SyncEnvelope<SyncResponse>;
    assert.equal(envelope.status, 200);
    assert.ok(envelope.data);
    return envelope.data;
  }

  return { app, pairingCode, desktop, phone, request, sync };
}

const historyOnly = { searchHistory: false, readingHistory: true, readingProgress: false, readLater: false };
const progressOnly = { ...historyOnly, readingHistory: false, readingProgress: true };

test("常用搜索按站点独立同步，支持排序、删除、幂等重试与旧版本冲突检测", async (t) => {
  const { app, desktop, phone, sync, request } = await session();
  t.after(() => app.close());
  const scope = { ...historyOnly, readingHistory: false, savedSearches: true };
  const first = { name: "中文", query: "language:chinese$" };
  const second = { name: "海岸", query: "ocean -tag:storm$" };
  const save = (groups: (typeof first)[], baseRevision = 0): SyncChange => ({
    id: randomUUID(),
    type: "put-saved-searches",
    baseRevision,
    entry: { groups },
  });
  const put = save([first, second]);
  const initial = await sync(desktop, 0, [put], site, scope);
  assert.equal(initial.supportsSavedSearches, true);
  assert.deepEqual((await sync(phone, 0, [], site, scope)).records[0]?.entry, { groups: [first, second] });
  assert.deepEqual((await sync(phone)).records, []);
  assert.deepEqual((await sync(phone, 0, [], "exhentai.org", scope)).records, []);
  const clear = await sync(phone, initial.cursor, [
    { type: "clear-search", baseRevision: initial.cursor, id: randomUUID() },
  ]);
  assert.deepEqual((await sync(phone, 0, [], site, scope)).records, initial.records);
  const reordered = await sync(phone, clear.cursor, [save([second, first], initial.cursor)], site, scope);
  assert.deepEqual(reordered.records[0]?.entry, { groups: [second, first] });
  const stale = await sync(desktop, reordered.cursor, [save([first], initial.cursor)], site, scope);
  assert.equal(stale.outcomes[0]?.status, "conflict");
  const removed = await sync(desktop, reordered.cursor, [save([], reordered.cursor)], site, scope);
  assert.deepEqual(removed.records[0]?.entry, { groups: [] });
  const replay = await sync(desktop, 0, [put], site, scope);
  assert.equal(replay.outcomes[0]?.status, "applied");
  assert.deepEqual(replay.records, removed.records);
  const duplicate = await request(phone, 0, [save([first, first])], site, scope);
  assert.deepEqual(await duplicate.packet.openResponse(duplicate.response.rawPayload), { status: 400 });
  const disabled = await request(phone, 0, [put], site, historyOnly);
  assert.deepEqual(await disabled.packet.openResponse(disabled.response.rawPayload), { status: 400 });
});

test("浏览历史和旧续读记录可按开关分别读取", async (t) => {
  const { app, desktop, phone, sync } = await session();
  t.after(() => app.close());
  const old = await sync(desktop, 0, [
    { id: randomUUID(), baseRevision: 0, type: "put-history", entry: { gallery, progress, visitedAt: 5 } },
    { id: randomUUID(), baseRevision: 0, type: "put-later", entry: { gallery, savedAt: 6 } },
  ]);
  const filtered = await sync(phone, 0, [], site, historyOnly);
  assert.deepEqual(
    filtered.records.map(({ collection, entry }) => ({ collection, entry })),
    [{ collection: "history", entry: { gallery, visitedAt: 5 } }],
  );
  assert.equal(filtered.cursor, old.cursor);
  const restored = await sync(phone, 0, [], site, progressOnly);
  assert.deepEqual(
    restored.records.map(({ collection, entry }) => ({ collection, entry })),
    [{ collection: "progress", entry: { progress, progressAt: 5 } }],
  );
});

test("单独上传的续读位置不会写入浏览历史，关闭进度时删除历史也可保留续读", async (t) => {
  const { app, desktop, phone, sync } = await session();
  t.after(() => app.close());
  const next = { ...progress, index: 13 };
  const update: SyncChange = {
    id: randomUUID(),
    baseRevision: 0,
    type: "put-progress",
    href: gallery.href,
    entry: { progress: next, progressAt: 7 },
  };
  const updated = await sync(phone, 0, [update], site, progressOnly);
  const hidden = await sync(desktop, 0, [], site, historyOnly);
  assert.deepEqual(hidden.records, []);
  assert.equal(hidden.cursor, updated.cursor);
  assert.deepEqual(
    (await sync(desktop, 0, [], site, progressOnly)).records.map(({ entry }) => entry),
    [{ progress: next, progressAt: 7 }],
  );
  const removed = await sync(
    desktop,
    hidden.cursor,
    [
      {
        id: randomUUID(),
        baseRevision: hidden.cursor,
        type: "delete-history",
        href: gallery.href,
        keepProgress: true,
      },
    ],
    site,
    historyOnly,
  );
  assert.equal(removed.records[0]?.entry, null);
  assert.deepEqual(
    (await sync(phone, 0, [], site, progressOnly)).records.map(({ entry }) => entry),
    [{ progress: next, progressAt: 7 }],
  );
});

test("两台设备用同一配对码独立加密请求，并按站点同步数据", async (t) => {
  const { app, desktop, phone, request, sync } = await session();
  t.after(() => app.close());
  assert.notDeepEqual((await request(desktop, 0, [])).packet.body, (await request(phone, 0, [])).packet.body);

  const writes: SyncChange[] = [
    {
      id: randomUUID(),
      baseRevision: 0,
      type: "put-search",
      term: "tag:example",
      searchedAt: 1,
      sourceDevice: "desktop",
    },
    {
      id: randomUUID(),
      baseRevision: 0,
      type: "put-history",
      entry: { gallery, progress, visitedAt: 2, sourceDevice: "desktop" },
    },
    { id: randomUUID(), baseRevision: 0, type: "put-later", entry: { gallery, savedAt: 3, sourceDevice: "desktop" } },
  ];
  const uploaded = await sync(desktop, 0, writes);
  assert.deepEqual(
    uploaded.outcomes,
    writes.map(({ id }) => ({ id, status: "applied" })),
  );
  const phoneRecords = await sync(phone);
  assert.deepEqual(phoneRecords.records, uploaded.records);
  assert.deepEqual(
    phoneRecords.records.map(({ entry }) => entry),
    [
      { searchedAt: 1, sourceDevice: "desktop" },
      { gallery, progress, visitedAt: 2, sourceDevice: "desktop" },
      { gallery, savedAt: 3, sourceDevice: "desktop" },
    ],
  );
  assert.deepEqual((await sync(phone, 0, [], "exhentai.org")).records, []);
  assert.deepEqual((await sync(phone, phoneRecords.cursor)).records, []);
});

test("浏览详情保留已有页码，主动往前翻页更新续读位置", async (t) => {
  const { app, desktop, phone, sync } = await session();
  t.after(() => app.close());
  const read = await sync(desktop, 0, [
    { id: randomUUID(), baseRevision: 0, type: "put-history", entry: { gallery, progress, visitedAt: 1 } },
  ]);
  const visited = await sync(phone, read.cursor, [
    {
      id: randomUUID(),
      baseRevision: read.cursor,
      type: "put-history",
      entry: { gallery: { ...gallery, pages: 0 }, visitedAt: 2 },
    },
  ]);
  assert.deepEqual(visited.records[0]?.entry, { gallery, progress, visitedAt: 2 });
  const earlierPage = { href: `${origin}/s/example/123-3`, index: 3 };
  const moved = await sync(phone, visited.cursor, [
    {
      id: randomUUID(),
      baseRevision: visited.cursor,
      type: "put-history",
      entry: { gallery, progress: earlierPage, visitedAt: 3 },
    },
  ]);
  assert.deepEqual(moved.records[0]?.entry, { gallery, progress: earlierPage, visitedAt: 3 });
});

test("重试保持幂等，离线写入和导入无法恢复已删除的稍后阅读", async (t) => {
  const { app, desktop, phone, sync } = await session();
  t.after(() => app.close());
  const save: SyncChange = {
    id: randomUUID(),
    baseRevision: 0,
    type: "put-later",
    entry: { gallery, savedAt: 1, sourceDevice: "desktop" },
  };
  const first = await sync(desktop, 0, [save]);
  assert.deepEqual(await sync(desktop, 0, [save]), first);
  const duplicate = await sync(phone, 0, [
    { ...save, id: randomUUID(), entry: { gallery, savedAt: 2, sourceDevice: "mobile" } },
  ]);
  assert.deepEqual(duplicate.records, first.records);
  const remove = { id: randomUUID(), baseRevision: first.cursor, type: "delete-later", href: gallery.href } as const;
  const removed = await sync(phone, first.cursor, [remove]);
  const stale = await sync(desktop, first.cursor, [{ ...save, id: randomUUID(), baseRevision: first.cursor }]);
  assert.deepEqual(stale.records, removed.records);
  assert.equal(stale.outcomes[0]?.status, "conflict");
  assert.equal(stale.records[0]?.entry, null);
  const imported = await sync(desktop, removed.cursor, [
    { ...save, id: randomUUID(), initial: true, baseRevision: removed.cursor },
  ]);
  assert.equal(imported.outcomes[0]?.status, "conflict");
  const restored = await sync(desktop, removed.cursor, [{ ...save, id: randomUUID(), baseRevision: removed.cursor }]);
  assert.equal(restored.outcomes[0]?.status, "applied");
});

test("清空搜索传播到其他设备，且旧关键词只可由新的搜索重新加入", async (t) => {
  const { app, desktop, phone, sync } = await session();
  t.after(() => app.close());
  const search: SyncChange = { id: randomUUID(), baseRevision: 0, type: "put-search", term: "example", searchedAt: 1 };
  const saved = await sync(desktop, 0, [search]);
  const cleared = await sync(phone, saved.cursor, [
    { id: randomUUID(), baseRevision: saved.cursor, type: "clear-search" },
  ]);
  assert.deepEqual((await sync(desktop)).records, [
    { collection: "search", key: "", entry: null, revision: cleared.cursor },
  ]);
  assert.equal((await sync(desktop, 0, [{ ...search, id: randomUUID() }])).outcomes[0]?.status, "conflict");
  const next = await sync(desktop, cleared.cursor, [{ ...search, id: randomUUID(), baseRevision: cleared.cursor }]);
  assert.equal(next.outcomes[0]?.status, "applied");
  assert.equal(next.records[0]?.key, "example");
});

test("分页游标能取回超过一页的变更", async (t) => {
  const { app, desktop, phone, sync } = await session();
  t.after(() => app.close());
  const first = await sync(
    desktop,
    0,
    Array.from({ length: 100 }, (_, index) => ({
      id: randomUUID(),
      type: "put-later",
      baseRevision: 0,
      entry: { gallery: { ...gallery, href: `${origin}/g/${index}/example/` }, savedAt: index },
    })),
  );
  const last = await sync(desktop, first.cursor, [
    { id: randomUUID(), baseRevision: first.cursor, type: "put-later", entry: { gallery, savedAt: 100 } },
  ]);
  const pulled = await sync(phone);
  assert.equal(pulled.hasMore, true);
  assert.deepEqual(pulled.records, first.records);
  const remainder = await sync(phone, pulled.cursor);
  assert.equal(remainder.hasMore, false);
  assert.deepEqual(remainder.records, last.records);
});

test("同步分页跳过超出订阅范围的记录并推进末页游标", async (t) => {
  const { app, desktop, phone, sync } = await session();
  t.after(() => app.close());
  const searchOnly = { ...historyOnly, readingHistory: false, searchHistory: true };
  const first = await sync(desktop, 0, [
    { id: randomUUID(), baseRevision: 0, type: "put-search", term: "示例", searchedAt: 1 },
    ...Array.from({ length: 99 }, (_, index) => ({
      id: randomUUID(),
      baseRevision: 0,
      type: "put-later" as const,
      entry: { gallery: { ...gallery, href: `${origin}/g/${index + 1}/example/` }, savedAt: 2 },
    })),
  ]);
  const last = await sync(desktop, first.cursor, [
    { id: randomUUID(), baseRevision: first.cursor, type: "put-history", entry: { gallery, progress, visitedAt: 5 } },
    { id: randomUUID(), baseRevision: first.cursor, type: "put-later", entry: { gallery, savedAt: 6 } },
  ]);
  const result = await sync(phone, 0, [], site, searchOnly);
  assert.equal(result.hasMore, false);
  assert.equal(result.cursor, last.cursor);
  assert.deepEqual(
    result.records.map(({ key }) => key),
    ["示例"],
  );
  const legacy = await sync(phone);
  assert.equal(legacy.hasMore, true);
  const later = await sync(phone, result.cursor, [], site, searchOnly);
  assert.equal(later.cursor, result.cursor);
  assert.deepEqual(later.records, []);
});

test("搜索取同一词的最近时间并保留当前站点最近八个词", async (t) => {
  const { app, desktop, phone, sync } = await session();
  t.after(() => app.close());
  const saved = await sync(
    desktop,
    0,
    Array.from({ length: 9 }, (_, index) => ({
      id: randomUUID(),
      type: "put-search",
      baseRevision: 0,
      term: `tag:${index}`,
      searchedAt: index + 10,
    })),
  );
  const recent = await sync(phone, 0, [
    { id: randomUUID(), baseRevision: 0, type: "put-search", term: "tag:1", searchedAt: 20, sourceDevice: "mobile" },
    { id: randomUUID(), baseRevision: 0, type: "put-search", term: "tag:1", searchedAt: 19, sourceDevice: "desktop" },
  ]);
  assert.equal(recent.records.filter(({ entry }) => entry !== null).length, 8);
  assert.equal(recent.records.find(({ key }) => key === "tag:0")?.entry, null);
  assert.deepEqual(recent.records.find(({ key }) => key === "tag:1")?.entry, {
    searchedAt: 20,
    sourceDevice: "mobile",
  });
  assert.deepEqual((await sync(desktop, saved.cursor)).records, recent.records.slice(-1));
  const renewed = await sync(phone, 0, [
    { id: randomUUID(), baseRevision: 0, type: "put-search", term: "tag:0", searchedAt: 21 },
  ]);
  assert.deepEqual(renewed.records.find(({ key }) => key === "tag:0")?.entry, { searchedAt: 21 });
  assert.equal(renewed.records.find(({ key }) => key === "tag:2")?.entry, null);
});

test("历史达到五百条时向已有设备移除最旧的进度，稍后阅读条目仍在", async (t) => {
  const { app, desktop, phone, sync } = await session();
  t.after(() => app.close());
  const oldest = await sync(desktop, 0, [
    { id: randomUUID(), baseRevision: 0, type: "put-history", entry: { gallery, progress, visitedAt: 1 } },
    { id: randomUUID(), baseRevision: 0, type: "put-later", entry: { gallery, savedAt: 2 } },
  ]);
  let cursor = oldest.cursor;
  for (let batch = 0; batch < 5; batch++) {
    const saved = await sync(
      desktop,
      cursor,
      Array.from({ length: 100 }, (_, index) => {
        const number = batch * 100 + index + 1_000;
        const entry = { gallery: { ...gallery, href: `${origin}/g/${number}/example/` }, visitedAt: number };
        return { id: randomUUID(), baseRevision: cursor, type: "put-history", entry };
      }),
    );
    cursor = saved.cursor;
  }
  assert.deepEqual((await sync(phone, cursor)).records, [
    { key: gallery.href, collection: "history", entry: null, revision: cursor + 1 },
  ]);
  const later = (await sync(phone)).records.find(({ collection }) => collection === "later");
  assert.deepEqual(later?.entry, { gallery, savedAt: 2 });
});

test("较晚上传的阅读进度按实际阅读时间合并，详情访问只刷新排序", async (t) => {
  const { app, desktop, phone, sync } = await session();
  t.after(() => app.close());
  await sync(desktop, 0, [
    {
      id: randomUUID(),
      baseRevision: 0,
      type: "put-history",
      entry: { gallery, visitedAt: 30, sourceDevice: "desktop" },
    },
  ]);
  const early = { href: `${origin}/s/example/123-3`, index: 3 };
  const result = await sync(phone, 0, [
    {
      id: randomUUID(),
      baseRevision: 0,
      type: "put-history",
      entry: { gallery, progress, visitedAt: 20, sourceDevice: "mobile" },
    },
    { id: randomUUID(), baseRevision: 0, type: "put-history", entry: { gallery, progress: early, visitedAt: 10 } },
  ]);
  assert.deepEqual(result.records[0]?.entry, { gallery, progress, visitedAt: 30, sourceDevice: "desktop" });
  const removed = await sync(desktop, result.cursor, [
    { id: randomUUID(), baseRevision: result.cursor, type: "delete-history", href: gallery.href },
  ]);
  const revisited = await sync(desktop, removed.cursor, [
    { id: randomUUID(), baseRevision: removed.cursor, type: "put-history", entry: { gallery, visitedAt: 50 } },
  ]);
  const stale = await sync(phone, result.cursor, [
    { id: randomUUID(), baseRevision: result.cursor, type: "put-history", entry: { gallery, progress, visitedAt: 40 } },
  ]);
  assert.equal(stale.outcomes[0]?.status, "conflict");
  assert.deepEqual(stale.records, revisited.records);
  assert.deepEqual(stale.records[0]?.entry, { gallery, visitedAt: 50 });
});

test("拒绝跨站链接和无效游标，并对支持的站点发出 CORS 响应", async (t) => {
  const { app, desktop, request } = await session();
  t.after(() => app.close());
  const conflict = await request(desktop, 1, []);
  assert.equal(conflict.response.statusCode, 200);
  assert.deepEqual(await conflict.packet.openResponse(conflict.response.rawPayload), { status: 409 });
  const invalid = await request(desktop, 0, [
    { id: randomUUID(), baseRevision: 0, type: "delete-later", href: "https://exhentai.org/g/123/example/" },
  ]);
  assert.equal(invalid.response.statusCode, 200);
  assert.deepEqual(await invalid.packet.openResponse(invalid.response.rawPayload), { status: 400 });
  const allowed = await app.inject({
    method: "OPTIONS",
    url: "/v1/sync",
    headers: {
      origin,
      "access-control-request-method": "POST",
      "access-control-request-headers": "content-type",
    },
  });
  assert.equal(allowed.statusCode, 204);
  assert.equal(allowed.headers["access-control-allow-origin"], origin);
});

test("拒绝明文、错误访问密钥和篡改，响应绑定到本次 HPKE 请求", async (t) => {
  const { app, desktop, phone, request } = await session();
  t.after(() => app.close());
  assert.equal((await app.inject({ method: "POST", url: "/v1/session" })).statusCode, 404);

  const cleartext = await app.inject({ method: "POST", url: "/v1/sync", payload: { site, cursor: 0, changes: [] } });
  assert.equal(cleartext.statusCode, 401);
  const wrongPairingCode = desktop.pairingCode.replace(/[^.]+$/, randomBytes(32).toString("base64url"));
  assert.equal((await request({ pairingCode: wrongPairingCode }, 0, [])).response.statusCode, 401);

  const legitimate = await request(desktop, 0, []);
  const other = await request(phone, 0, []);
  await assert.rejects(other.packet.openResponse(legitimate.response.rawPayload));
  const tampered = Buffer.from(legitimate.packet.body);
  tampered[tampered.length - 1] = (tampered.at(-1) ?? 0) ^ 1;
  const rejected = await app.inject({
    method: "POST",
    url: "/v1/sync",
    headers: { "content-type": syncContentType },
    payload: tampered,
  });
  assert.equal(rejected.statusCode, 401);
});

test("服务重启复用首次部署的配对码，新请求仍可读取原库", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "better-eh-hpke-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "sync.sqlite");
  const first = await session(path);
  try {
    await first.sync(first.desktop, 0, [
      { id: randomUUID(), baseRevision: 0, type: "put-search", term: "persisted", searchedAt: 1 },
    ]);
  } finally {
    await first.app.close();
  }

  const second = await session(path);
  try {
    assert.equal(second.pairingCode, first.pairingCode);
    assert.equal((await second.sync(first.desktop)).records[0]?.key, "persisted");
  } finally {
    await second.app.close();
  }
});

test("选词偏好仅在显式开启后按站点同步，清除后拒绝旧版本回写", async (t) => {
  const { app, desktop, phone, sync } = await session();
  t.after(() => app.close());
  const scope = { ...historyOnly, readingHistory: false, tagPicks: true };
  const item = { prefix: "cat", key: "tag:cat", time: Date.now(), count: 1 };
  const save = (baseRevision: number, picks: (typeof item)[], clearedAt = 0): SyncChange => ({
    type: "put-tag-picks",
    id: randomUUID(),
    baseRevision,
    entry: { clearedAt, picks },
  });
  const first = await sync(desktop, 0, [save(0, [item])], site, scope);
  assert.equal(first.supportsTagPicks, true);
  assert.deepEqual((await sync(phone, 0, [], site, scope)).records[0]?.entry, { clearedAt: 0, picks: [item] });
  assert.deepEqual((await sync(phone)).records, []);
  assert.deepEqual((await sync(phone, 0, [], "exhentai.org", scope)).records, []);
  const cleared = await sync(phone, first.cursor, [save(first.cursor, [], item.time)], site, scope);
  const stale = await sync(desktop, first.cursor, [save(first.cursor, [item])], site, scope);
  assert.equal(stale.outcomes[0]?.status, "conflict");
  assert.deepEqual(stale.records, cleared.records);
});
