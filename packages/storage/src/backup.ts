import type { BackupProgress, ServerBackup } from "@better-eh/core";
import { syncContentType } from "@better-eh/core/sync-crypto";
import { createCacheTransport } from "./cache-transport";

const chunkSize = 2 * 1024 * 1024;

async function outputFile(name: string) {
  const picker = (
    window as Window & {
      /**
       * 支持直接写文件的浏览器使用系统保存对话框。
       */
      showSaveFilePicker?: (options: Record<string, string>) => Promise<FileSystemFileHandle>;
    }
  ).showSaveFilePicker;
  if (picker) {
    const handle = await picker.call(window, { suggestedName: name });
    return (await handle.createWritable()).getWriter();
  }
  // Safari 等浏览器由下载管理器接管 Blob，不在 JS 堆中拼接整个 ZIP。
  const stream = new TransformStream<Uint8Array, Uint8Array>();
  const blob = new Response(stream.readable, { headers: { "Content-Type": "application/zip" } }).blob();
  void blob.catch(() => undefined);
  const writer = stream.writable.getWriter();
  return {
    write: (bytes: Uint8Array) => writer.write(bytes),
    abort: () => writer.abort(),
    async close() {
      await writer.close();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await blob);
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    },
  };
}

type Request = ReturnType<typeof createCacheTransport>;
type Report = Parameters<ServerBackup>[1];

function connection(request: Request, signal: AbortSignal) {
  return async (payload: object, bytes?: Uint8Array) => {
    const response = await request(payload, 90000, signal, bytes);
    const data = response?.data as
      | (Omit<BackupProgress, "phase"> & {
          /**
           * 服务端校验失败时进入终止状态。
           */
          phase: BackupProgress["phase"] | "failed";
          /**
           * 本次任务标识。
           */
          id: string;
          /**
           * 加密响应中的状态码。
           */
          status: number;
        })
      | undefined;
    if (data?.status === 409) {
      throw new Error("busy");
    }
    if (!response) {
      throw new Error("unavailable");
    }
    if (
      data?.status !== 200 ||
      !data.id ||
      !Number.isSafeInteger(data.total) ||
      !Number.isSafeInteger(data.done) ||
      data.phase === "failed"
    ) {
      throw new Error("failed");
    }
    return { ...data, phase: data.phase, bytes: response.bytes };
  };
}

type Send = ReturnType<typeof connection>;

async function upload(send: Send, id: string, file: File, report: Report) {
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    const bytes = new Uint8Array(await file.slice(offset, offset + chunkSize).arrayBuffer());
    const result = await send({ action: "write", id, offset }, bytes);
    if (result.done !== offset + bytes.length) {
      throw new Error("failed");
    }
    report({ phase: "upload", done: result.done, total: file.size });
  }
  report({ phase: "validate", done: 0, total: file.size });
  await send({ action: "finish", id });
}

async function download(
  send: Send,
  id: string,
  total: number,
  output: Awaited<ReturnType<typeof outputFile>>,
  report: Report,
) {
  for (let offset = 0; offset < total;) {
    const { bytes } = await send({ action: "read", id, offset });
    if (!bytes?.length || offset + bytes.length > total) {
      throw new Error("failed");
    }
    await output.write(bytes);
    offset += bytes.length;
    report({ phase: "download", done: offset, total });
  }
  await output.close();
}

/**
 * 通过服务器后台任务导入或导出所有站点的数据。
 *
 * @param endpoint 已保存的同步端点。
 * @param code 已配对的访问资料。
 * @return 可报告进度的传输操作。
 */
export function createServerBackup(endpoint: string, code: string): ServerBackup {
  const request = createCacheTransport(new URL("backup", endpoint), code, syncContentType, false);
  return async (input, report, signal) => {
    const send = connection(request, signal);
    const name = "better-eh-" + new Date().toISOString().slice(0, 10) + ".zip";
    const output = input ? undefined : await outputFile(name);
    let id: string | undefined;
    try {
      const start = await send(
        input ? { action: "import", size: input.file.size, mode: input.mode } : { action: "export" },
      );
      id = start.id;
      if (input) {
        await upload(send, id, input.file, report);
      }
      for (;;) {
        const { phase, done, total } = await send({ action: "status", id });
        report({ phase, done, total });
        if (phase === "done" && input) {
          break;
        }
        if (phase === "download" && output) {
          await download(send, id, total, output, report);
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 450));
      }
    } catch (error) {
      await output?.abort().catch(() => undefined);
      throw error;
    } finally {
      if (id) {
        await request({ action: "close", id }, 15000).catch(() => undefined);
      }
    }
  };
}
