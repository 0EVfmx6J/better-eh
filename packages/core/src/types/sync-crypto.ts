/**
 * 解密后的同步响应。
 */
export interface SyncEnvelope<T> {
  /**
   * 源站返回的业务状态。
   */
  status: number;
  /**
   * 同步成功时返回的数据。
   */
  data?: T;
}
