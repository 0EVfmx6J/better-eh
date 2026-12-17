import type { SyncFeatures } from "@better-eh/core";

/**
 * 保存在脚本管理器中的同步连接设置。
 */
export interface SyncSettings {
  /**
   * 同步服务的基础地址。
   */
  server: string;
  /**
   * 包含源站公钥和访问密钥的配对码。
   */
  pairingCode: string;
  /**
   * 这台设备是否使用远程存储。
   */
  enabled?: boolean;
  /**
   * 这台设备各项能力的开关。
   */
  features?: SyncFeatures;
}
