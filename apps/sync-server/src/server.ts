import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { imageCacheContentType, maxCachedImageBytes } from "@better-eh/core/image-cache";
import { maxCachedPageBytes, pageCacheContentType } from "@better-eh/core/page-cache";
import { syncContentType } from "@better-eh/core/sync-crypto";
import { siteOrigins } from "./dto/sync-request.ts";
import { SyncModule } from "./sync.module.ts";

/**
 * 初始化使用 Fastify 适配器的 NestJS 同步服务。
 *
 * @param databasePath 可选的 SQLite 文件路径或内存标记。
 * @return 已完成初始化、尚未监听端口的应用。
 * @throws 无法初始化数据库或 HTTP 服务时抛出。
 */
export async function createServer(databasePath?: string): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({ bodyLimit: 4 * 1024 * 1024, requestTimeout: 30_000 });
  adapter.getInstance().addContentTypeParser(syncContentType, { parseAs: "buffer" }, (_request, body, done) => {
    done(null, body);
  });
  adapter
    .getInstance()
    .addContentTypeParser(
      pageCacheContentType,
      { parseAs: "buffer", bodyLimit: maxCachedPageBytes + 4096 },
      (_request, body, done) => done(null, body),
    );
  adapter
    .getInstance()
    .addContentTypeParser(
      imageCacheContentType,
      { parseAs: "buffer", bodyLimit: maxCachedImageBytes + 4096 },
      (_request, body, done) => done(null, body),
    );
  adapter.getInstance().addHook("onRequest", async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
  });

  const app = await NestFactory.create<NestFastifyApplication>(SyncModule.register(databasePath), adapter, {
    logger: false,
    abortOnError: false,
  });
  app.enableCors({
    origin: siteOrigins,
    methods: ["POST"],
    allowedHeaders: ["Content-Type"],
    maxAge: 600,
  });

  try {
    return await app.init();
  } catch (error) {
    await app.close();
    throw error;
  }
}
