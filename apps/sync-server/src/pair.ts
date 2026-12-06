import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { SyncEncryptionService } from "./service/sync-encryption.service.ts";
import { SyncModule } from "./sync.module.ts";

const app = await NestFactory.createApplicationContext(SyncModule.register(), { logger: false, abortOnError: false });
try {
  console.log(app.get(SyncEncryptionService).exportPairingCode());
} finally {
  await app.close();
}
