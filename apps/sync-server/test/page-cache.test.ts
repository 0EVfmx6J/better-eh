import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pageCacheContentType } from "@better-eh/core/page-cache";
import { createSyncRequest } from "@better-eh/core/sync-crypto";
import { createServer } from "../src/server.ts";
import { SyncEncryptionService } from "../src/service/sync-encryption.service.ts";

type App = Awaited<ReturnType<typeof createServer>>;

const key = "a".repeat(64);
const url = "/v1/page-cache";
const headers = { origin: "https://e-hentai.org", "content-type": pageCacheContentType };

function snapshot(title: string): Buffer {
  return Buffer.from(
    JSON.stringify({
      url: "https://e-hentai.org/s/token/123-1",
      page: { kind: "reader", title, image: "https://ehgt.org/page.png", index: 1, total: 1 },
    }),
  );
}

async function exchange(app: App, action: "get" | "put", bytes?: Uint8Array) {
  const code = app.get(SyncEncryptionService).exportPairingCode();
  const request = await createSyncRequest(code, { action, key }, bytes);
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
  } finally {
    await app?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
