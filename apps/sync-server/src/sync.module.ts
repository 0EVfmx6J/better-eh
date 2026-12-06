import { Module, type DynamicModule } from "@nestjs/common";
import { DatabaseConnection, databasePathToken, resolveDatabasePath } from "./config/database.ts";
import { HealthController } from "./controller/health.controller.ts";
import { SyncController } from "./controller/sync.controller.ts";
import { SyncRepository } from "./repository/sync.repository.ts";
import { SyncEncryptionService } from "./service/sync-encryption.service.ts";
import { SyncService } from "./service/sync.service.ts";

@Module({
  controllers: [HealthController, SyncController],
  providers: [DatabaseConnection, SyncRepository, SyncEncryptionService, SyncService],
})
// 注册同步服务的控制器、业务服务和数据仓储。
export class SyncModule {
  static register(databasePath?: string): DynamicModule {
    return {
      module: SyncModule,
      providers: [{ provide: databasePathToken, useValue: resolveDatabasePath(databasePath) }],
    };
  }
}
