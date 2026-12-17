import { Aes128Gcm, CipherSuite, HkdfSha256, type RecipientContext, type SenderContext } from "@hpke/core";
import { DhkemX25519HkdfSha256 } from "@hpke/dhkem-x25519";
import { t } from "./messages.ts";

const suite = new CipherSuite({ kem: new DhkemX25519HkdfSha256(), kdf: new HkdfSha256(), aead: new Aes128Gcm() });
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const keySize = 16;
const nonceSize = 12;
const tagSize = 16;
const pairPrefix = "better-eh-v1.";
const mediaType = "application/vnd.better-eh.sync+json";
const header = new Uint8Array([1, 0, suite.kem.id, 0, suite.kdf.id, 0, suite.aead.id]);
const requestInfo = joinBytes(encoder.encode(mediaType + " request\0"), header);
const responseInfo = encoder.encode(mediaType + " response");

// 同步请求和响应的外层二进制类型。
export const syncContentType = "application/octet-stream";

function joinBytes(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function encodePayload(data: object, bytes?: Uint8Array): Uint8Array<ArrayBuffer> {
  const json = encoder.encode(JSON.stringify(data));
  return bytes ? joinBytes(json, new Uint8Array(1), bytes) : json;
}

function decodePayload(plaintext: ArrayBuffer) {
  const payload = new Uint8Array(plaintext);
  // JSON 文本中的空字符总是经过转义，原始零字节可用于分隔图片数据。
  const boundary = payload.indexOf(0);
  const json = boundary === -1 ? payload : payload.subarray(0, boundary);
  const data: unknown = JSON.parse(decoder.decode(json));
  return { data, bytes: boundary === -1 ? undefined : payload.subarray(boundary + 1) };
}

/**
 * 将部署配对材料写成一行配对码。
 *
 * @param publicKey 源站公钥的 Base64URL 编码。
 * @param accessKey 访问密钥的 Base64URL 编码。
 * @return 可由设备导入的配对码。
 */
export function encodePairingCode(publicKey: string, accessKey: string): string {
  return pairPrefix + publicKey + "." + accessKey;
}

function parsePairingCode(code: string) {
  const match = /^better-eh-v1\.([\w-]{43})\.([\w-]{43})$/.exec(code);
  if (!match?.[1] || !match[2]) {
    throw new Error(t("sync.transport.invalidPair"));
  }
  const publicKey = Uint8Array.from(atob(match[1].replaceAll("-", "+").replaceAll("_", "/")), (byte) =>
    byte.charCodeAt(0),
  );
  return { publicKey, accessKey: match[2] };
}

async function responseParameters(context: SenderContext | RecipientContext, enc: Uint8Array, nonce: Uint8Array) {
  // RFC 9458 §4.4 使用当前请求的 exporter，为响应独立派生密钥和 nonce。
  const secret = await context.export(responseInfo, keySize);
  const input = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits", "deriveKey"]);
  const parameters = { name: "HKDF", hash: "SHA-256", salt: joinBytes(enc, nonce) };
  const [key, iv] = await Promise.all([
    crypto.subtle.deriveKey(
      { ...parameters, info: encoder.encode("key") },
      input,
      { name: "AES-GCM", length: 128 },
      false,
      ["encrypt", "decrypt"],
    ),
    crypto.subtle.deriveBits({ ...parameters, info: encoder.encode("nonce") }, input, nonceSize * 8),
  ]);
  return { key, algorithm: { name: "AES-GCM", iv } };
}

/**
 * 导入用于解封同步请求的源站私钥。
 *
 * @param bytes 原始的源站私钥字节。
 * @return 可用于 HPKE 解封的私钥。
 */
export function importSyncPrivateKey(bytes: Uint8Array): Promise<CryptoKey> {
  return suite.kem.deserializePrivateKey(bytes);
}

/**
 * 为单次同步封装请求并保留验证响应的上下文。
 *
 * @param pairingCode 包含源站公钥和访问密钥的配对码。
 * @param payload 待同步的业务数据。
 * @param bytes 可选的加密图片字节。
 * @return 加密后的请求及用于解密对应响应的方法。
 */
export async function createSyncRequest(pairingCode: string, payload: object, bytes?: Uint8Array) {
  const { publicKey, accessKey } = parsePairingCode(pairingCode);
  const recipientPublicKey = await suite.kem.deserializePublicKey(publicKey);
  const context = await suite.createSenderContext({ recipientPublicKey, info: requestInfo });
  const enc = new Uint8Array(context.enc);
  const ciphertext = await context.seal(encodePayload({ accessKey, payload }, bytes));
  async function openResponseWithBytes(response: Uint8Array) {
    if (response.length < keySize + tagSize) {
      throw new Error(t("sync.transport.invalidReply"));
    }
    const nonce = response.subarray(0, keySize);
    const { key, algorithm } = await responseParameters(context, enc, nonce);
    const plaintext = await crypto.subtle.decrypt(algorithm, key, new Uint8Array(response.subarray(keySize)));
    return decodePayload(plaintext);
  }
  return {
    body: joinBytes(header, enc, new Uint8Array(ciphertext)),
    async openResponse(response: Uint8Array): Promise<unknown> {
      return (await openResponseWithBytes(response)).data;
    },
    openResponseWithBytes,
  };
}

/**
 * 解封单次同步请求并准备加密该次响应。
 *
 * @param recipientKey 同步源站的私钥。
 * @param body 接收到的同步密文。
 * @return 解密后的请求及用于加密对应响应的方法。
 * @throws 请求格式错误或密文无法验证时抛出。
 */
export async function openSyncRequest(recipientKey: CryptoKey, body: Uint8Array) {
  const endOfEnc = header.length + suite.kem.encSize;
  if (body.length < endOfEnc + tagSize || !header.every((byte, index) => byte === body[index])) {
    throw new Error(t("sync.transport.invalidPacket"));
  }
  const enc = body.subarray(header.length, endOfEnc);
  const context = await suite.createRecipientContext({ recipientKey, enc, info: requestInfo });
  const plaintext = await context.open(body.subarray(endOfEnc));
  return {
    ...decodePayload(plaintext),
    async sealResponse(response: object, bytes?: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
      const nonce = crypto.getRandomValues(new Uint8Array(keySize));
      const { key, algorithm } = await responseParameters(context, enc, nonce);
      const ciphertext = await crypto.subtle.encrypt(algorithm, key, encodePayload(response, bytes));
      return joinBytes(nonce, new Uint8Array(ciphertext));
    },
  };
}
