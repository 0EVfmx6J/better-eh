import type { SyncFeatures, ServerBackup } from "@better-eh/core";

/**
 * 用户脚本提供的设备同步设置与连接操作。
 */
export interface SyncSettingsControls {
  /**
   * 当前已保存的同步服务地址。
   */
  server: string;
  /**
   * 本机是否启用同步。
   */
  enabled: boolean;
  /**
   * 本机已保存的独立开关。
   */
  features: SyncFeatures;
  /**
   * 当前已配对服务的备份操作。
   */
  backup?: ServerBackup;
  /**
   * 验证服务地址和配对码，留空时尝试使用当前地址的已保存配对码。
   *
   * @param server 待验证的服务地址。
   * @param pairingCode 待验证的配对码。
   * @return 服务成功响应后完成的任务。
   */
  check: (server: string, pairingCode: string) => Promise<void>;
  /**
   * 验证并保存配置，然后重新加载脚本以连接新服务。
   *
   * @param server 准备保存的服务地址。
   * @param pairingCode 准备保存的配对码。
   * @param enabled 是否启用远程存储。
   * @param features 要保存的各项开关。
   * @return 完成验证和持久化后的任务。
   */
  save: (server: string, pairingCode: string, enabled: boolean, features: SyncFeatures) => Promise<void>;
  /**
   * 移除当前设备的连接配置并切回本地存储。
   *
   * @return 完成持久化后的任务。
   */
  disconnect: () => Promise<void>;
}
