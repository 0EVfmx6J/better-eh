/**
 * 已选择的本地 ZIP 及还原策略。
 */
export interface BackupInput {
  /**
   * 用户选择的归档。
   */
  file: File;
  /**
   * 保留冲突项或覆盖。
   */
  mode: "merge" | "replace";
}

/**
 * 当前阶段内的实际字节数或文件数。
 */
export interface BackupProgress {
  /**
   * 当前操作。
   */
  phase: "prepare" | "pack" | "upload" | "download" | "validate" | "apply" | "done";
  /**
   * 已完成的数量。
   */
  done: number;
  /**
   * 总量未知时为零。
   */
  total: number;
}

/**
 * 在已保存的服务器执行加密分块备份。
 *
 * @param input 导入文件，导出时留空。
 * @param report 进度变更回调。
 * @param signal 请求取消信号。
 * @return 完成传输和服务端处理后的通知。
 */
export type ServerBackup = (
  input: BackupInput | undefined,
  report: (progress: BackupProgress) => void,
  signal: AbortSignal,
) => Promise<void>;
