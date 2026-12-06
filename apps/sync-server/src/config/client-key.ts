import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { z } from "zod";

const pairingKeysSchema = z.object({ privateKey: z.string(), accessKey: z.string().regex(/^[\w-]{43}$/) });

function generateKeys() {
  const { privateKey } = generateKeyPairSync("x25519");
  return JSON.stringify({
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }),
    accessKey: randomBytes(32).toString("base64url"),
  });
}

function readKeys(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}

function initializeKey(path: string): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const pending = path + "." + randomUUID() + ".tmp";
  writeFileSync(pending, generateKeys(), { mode: 0o600, flag: "wx" });
  try {
    // 原子发布完整密钥文件，并允许并发启动的进程复用同一把钥匙。
    linkSync(pending, path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      throw error;
    }
  } finally {
    unlinkSync(pending);
  }
}

/**
 * 在首次部署时生成配对密钥，并在重启时继续使用同一份私钥。
 *
 * @param databasePath 部署的数据库位置或供测试使用的内存标记。
 * @return 持久化的源站密钥和访问密钥。
 * @throws 密钥文件损坏、丢失或无法读写时抛出。
 */
export function loadPairingKeys(databasePath: string) {
  let content = generateKeys;
  if (databasePath !== ":memory:") {
    const path = resolve(databasePath + ".pairing.json");
    const existing = readKeys(path);
    if (existing === undefined) {
      initializeKey(path);
    }
    content = () => existing ?? readFileSync(path, "utf8");
  }
  const keys = pairingKeysSchema.parse(JSON.parse(content()));
  const privateKey = createPrivateKey(keys.privateKey);
  const { x } = createPublicKey(privateKey).export({ format: "jwk" });
  const { d } = privateKey.export({ format: "jwk" });
  if (privateKey.asymmetricKeyType !== "x25519" || !x || !d) {
    throw new Error("同步配对密钥文件格式不正确。");
  }
  return { publicKey: x, privateKey: Buffer.from(d, "base64url"), accessKey: Buffer.from(keys.accessKey, "base64url") };
}
