// 保存在脚本管理器中的同步连接设置。
export interface SyncSettings {
  // 同步服务的基础地址。
  server: string;
  // 包含源站公钥和访问密钥的配对码。
  pairingCode: string;
}
