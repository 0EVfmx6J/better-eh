import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { imageCacheContentType } from "@better-eh/core/image-cache";
import { createSyncRequest } from "@better-eh/core/sync-crypto";
import { createServer } from "../src/server.ts";
import { SyncEncryptionService } from "../src/service/sync-encryption.service.ts";

const url = "/v1/image-cache";
const headers = { origin: "https://e-hentai.org", "content-type": imageCacheContentType };
const prefix = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const image = Buffer.concat([prefix, randomBytes(64)]);
const keys = ["a", "b", "c"].map((value) => value.repeat(64));

type App = Awaited<ReturnType<typeof createServer>>;

async function exchange(app: App, action: "get" | "put", key: string, bytes?: Uint8Array, replace?: true) {
  const code = app.get(SyncEncryptionService).exportPairingCode();
  const packet = await createSyncRequest(code, { action, key, replace }, bytes);
  const response = await app.inject({ method: "POST", url, headers, payload: Buffer.from(packet.body) });
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["content-type"], imageCacheContentType);
  assert.equal(response.rawPayload.includes(image), false);
  return packet.openResponseWithBytes(response.rawPayload);
}

async function replaceImage(app: App, key: string, replacement: Buffer): Promise<void> {
  assert.deepEqual((await exchange(app, "put", key, replacement, true)).data, { status: 200 });
  assert.deepEqual((await exchange(app, "put", key, image)).data, { status: 200 });
  assert.deepEqual((await exchange(app, "get", key)).data, { status: 200, type: "image/gif" });
}

test("缓存读写使用配对密钥和图片密文，超额时按写入顺序淘汰", async () => {
  const directory = await mkdtemp(join(tmpdir(), "better-eh-image-cache-"));
  const config = join(directory, "config.json");
  const db = join(directory, "sync.sqlite");
  const previousConfig = process.env.BETTER_EH_CONFIG_FILE;
  const previousCache = process.env.BETTER_EH_IMAGE_CACHE_DIR;
  process.env.BETTER_EH_CONFIG_FILE = config;
  process.env.BETTER_EH_IMAGE_CACHE_DIR = join(directory, "image-cache");
  let app: App | undefined;
  try {
    await writeFile(config, JSON.stringify({ imageCacheMaxBytes: image.length * 2 }));
    app = await createServer(db);
    const [first, second, third] = keys as [string, string, string];
    const code = app.get(SyncEncryptionService).exportPairingCode();
    const wrongCode = code.replace(/\.[\w-]+$/, "." + randomBytes(32).toString("base64url"));
    const invalid = await createSyncRequest(wrongCode, { action: "get", key: first });
    const rejected = await app.inject({ method: "POST", url, headers, payload: Buffer.from(invalid.body) });
    assert.equal(rejected.statusCode, 401);
    assert.deepEqual((await exchange(app, "put", first, image)).data, { status: 200 });
    assert.deepEqual((await exchange(app, "put", second, image)).data, { status: 200 });
    const hit = await exchange(app, "get", first);
    assert.deepEqual(hit.data, { status: 200, type: "image/png" });
    assert.deepEqual(Buffer.from(hit.bytes ?? []), image);

    const replacement = Buffer.concat([Buffer.from("GIF89a"), randomBytes(66)]);
    await replaceImage(app, second, replacement);
    await app.close();

    app = await createServer(db);
    const thirdImage = Buffer.concat([prefix, randomBytes(63)]);
    await exchange(app, "put", third, thirdImage);
    assert.deepEqual((await exchange(app, "get", first)).data, { status: 404 });
    assert.deepEqual(Buffer.from((await exchange(app, "get", second)).bytes ?? []), replacement);
    assert.deepEqual(Buffer.from((await exchange(app, "get", third)).bytes ?? []), thirdImage);
    const stored = await readdir(join(directory, "image-cache"));
    assert.equal(stored.length, 2);
    assert.deepEqual((await exchange(app, "put", first, Buffer.alloc(image.length * 2 + 1))).data, { status: 413 });
  } finally {
    if (previousConfig === undefined) {
      delete process.env.BETTER_EH_CONFIG_FILE;
    } else {
      process.env.BETTER_EH_CONFIG_FILE = previousConfig;
    }
    if (previousCache === undefined) {
      delete process.env.BETTER_EH_IMAGE_CACHE_DIR;
    } else {
      process.env.BETTER_EH_IMAGE_CACHE_DIR = previousCache;
    }
    await app?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
