import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { z } from "zod";

const configSchema = z.strictObject({
  imageCacheMaxBytes: z.int().positive().default(50_000_000_000),
});

// 用于注入图片缓存的目录和容量。
export const imageCacheConfigToken = Symbol("IMAGE_CACHE_CONFIG");

/**
 * 读取服务启动时使用的图片缓存配置。
 *
 * @param databasePath SQLite 路径或内存数据库标记。
 * @return 生效的目录和最大缓存字节数。
 */
export function resolveImageCacheConfig(databasePath: string) {
  const configPath = process.env.BETTER_EH_CONFIG_FILE;
  const { imageCacheMaxBytes } = configSchema.parse(configPath ? JSON.parse(readFileSync(configPath, "utf8")) : {});
  const explicit = process.env.BETTER_EH_CACHE_DIR;
  const directory = explicit
    ? resolve(explicit)
    : databasePath === ":memory:"
      ? undefined
      : resolve(dirname(databasePath), "cache");
  return { directory, maxBytes: imageCacheMaxBytes };
}
