import { Module, type DynamicModule } from "@nestjs/common";
import { BackupService } from "./backup/backup.service.ts";
import { DatabaseConnection, databasePathToken, resolveDatabasePath } from "./config/database.ts";
import { imageCacheConfigToken, resolveImageCacheConfig } from "./config/image-cache.ts";
import { BackupController } from "./controller/backup.controller.ts";
import { HealthController } from "./controller/health.controller.ts";
import { ImageCacheController } from "./controller/image-cache.controller.ts";
import { PageCacheController } from "./controller/page-cache.controller.ts";
import { SyncController } from "./controller/sync.controller.ts";
import { SyncRepository } from "./repository/sync.repository.ts";
import { CacheService } from "./service/cache.service.ts";
import { SyncEncryptionService } from "./service/sync-encryption.service.ts";
import { SyncService } from "./service/sync.service.ts";

@Module({
  controllers: [BackupController, HealthController, ImageCacheController, PageCacheController, SyncController],
  providers: [BackupService, CacheService, DatabaseConnection, SyncRepository, SyncEncryptionService, SyncService],
})
// 注册同步服务的控制器、业务服务和数据仓储。
export class SyncModule {
  static register(databasePath?: string): DynamicModule {
    const path = resolveDatabasePath(databasePath);
    return {
      module: SyncModule,
      providers: [
        { provide: databasePathToken, useValue: path },
        { provide: imageCacheConfigToken, useFactory: () => resolveImageCacheConfig(path) },
      ],
    };
  }
}
