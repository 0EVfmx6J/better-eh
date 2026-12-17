import { timingSafeEqual } from "node:crypto";
import { Inject, Injectable, StreamableFile, UnauthorizedException } from "@nestjs/common";
import { encodePairingCode, importSyncPrivateKey, openSyncRequest } from "@better-eh/core/sync-crypto";
import { loadPairingKeys } from "../config/client-key.ts";
import { databasePathToken } from "../config/database.ts";

@Injectable()
// 持有源站密钥并验证加密请求中的访问密钥。
export class SyncEncryptionService {
  private readonly keys;
  private recipientKey?: Promise<CryptoKey>;

  constructor(@Inject(databasePathToken) databasePath: string) {
    this.keys = loadPairingKeys(databasePath);
  }

  exportPairingCode(): string {
    return encodePairingCode(this.keys.publicKey, this.keys.accessKey.toString("base64url"));
  }

  async openRequest(body: unknown, type: string) {
    const request = Buffer.isBuffer(body) ? await this.decrypt(body).catch(() => undefined) : undefined;
    if (!request) {
      throw new UnauthorizedException({ error: "invalid_sync_envelope" });
    }
    const respond = async (payload: object, bytes?: Uint8Array) =>
      new StreamableFile(await request.sealResponse(payload, bytes), { type });
    return { payload: request.payload, bytes: request.bytes, respond };
  }

  private async decrypt(body: Buffer) {
    this.recipientKey ??= importSyncPrivateKey(this.keys.privateKey);
    const request = await openSyncRequest(await this.recipientKey, body);
    const envelope = request.data;
    if (!envelope || typeof envelope !== "object" || !("accessKey" in envelope) || !("payload" in envelope)) {
      return undefined;
    }
    const { accessKey, payload } = envelope;
    if (typeof accessKey !== "string" || !/^[\w-]{43}$/.test(accessKey)) {
      return undefined;
    }
    const supplied = Buffer.from(accessKey, "base64url");
    if (!timingSafeEqual(this.keys.accessKey, supplied)) {
      return undefined;
    }
    return { payload, bytes: request.bytes, sealResponse: request.sealResponse };
  }
}
