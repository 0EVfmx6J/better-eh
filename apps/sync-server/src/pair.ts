import "reflect-metadata";
import { resolveDatabasePath } from "./config/database.ts";
import { SyncEncryptionService } from "./service/sync-encryption.service.ts";

/**
 * 读取配对码时无需启动第二个服务，避免清理正在执行的备份任务。
 */
const service = new SyncEncryptionService(resolveDatabasePath());
console.log(service.exportPairingCode());
