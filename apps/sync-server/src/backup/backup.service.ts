import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { appendFile, mkdir, open, rm } from "node:fs/promises";
import { join } from "node:path";
import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { z } from "zod";
import { imageCacheConfigToken, type resolveImageCacheConfig } from "../config/image-cache.ts";
import { CacheService } from "../service/cache.service.ts";
import type { BackupJob } from "../types/backup.ts";
import { exportData } from "./export.ts";
import { validateArchive } from "./import.ts";
import { installArchive } from "./swap.ts";

const chunkSize = 2 * 1024 * 1024;
const id = z.uuid();
const offset = z.int().nonnegative();
const commands = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("export") }),
  z.strictObject({ action: z.literal("import"), mode: z.enum(["merge", "replace"]), size: z.int().positive() }),
  z.strictObject({ action: z.literal("status"), id }),
  z.strictObject({ action: z.literal("read"), id, offset }),
  z.strictObject({ action: z.literal("write"), id, offset }),
  z.strictObject({ action: z.literal("finish"), id }),
  z.strictObject({ action: z.literal("close"), id }),
]);
type Command = z.infer<typeof commands>;

function state({ id, phase, done, total }: BackupJob) {
  return { status: 200, id, phase, done, total };
}

async function readChunk(job: BackupJob, offset: number) {
  if (job.phase !== "download" || offset >= job.total) {
    return { status: 400 };
  }
  const file = await open(join(job.root, "backup.zip"), "r");
  try {
    const buffer = Buffer.alloc(Math.min(chunkSize, job.total - offset));
    const { bytesRead } = await file.read(buffer, 0, buffer.length, offset);
    return { ...state(job), bytes: buffer.subarray(0, bytesRead) };
  } finally {
    await file.close();
  }
}

@Injectable()
// 单人服务器只保留一个活动任务，限制临时空间和并发写入。
export class BackupService implements OnApplicationShutdown {
  private job?: BackupJob;
  private controller?: AbortController;
  private task?: Promise<void>;
  private timer?: NodeJS.Timeout;
  private busy = false;

  constructor(
    private readonly cache: CacheService,
    @Inject(imageCacheConfigToken) private readonly config: ReturnType<typeof resolveImageCacheConfig>,
  ) {}

  private expire() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.close().catch(() => undefined), 30 * 60 * 1000);
    this.timer.unref();
  }

  private async close() {
    const job = this.job;
    if (!job) {
      return;
    }
    clearTimeout(this.timer);
    if (job.phase !== "apply") {
      this.controller?.abort();
    }
    await this.task;
    if (job.phase !== "failed" || !existsSync(join(job.root, "old"))) {
      await rm(job.root, { recursive: true, force: true });
    }
    this.job = undefined;
  }

  async onApplicationShutdown() {
    await this.close();
  }

  private run(job: BackupJob, operation: () => Promise<void>) {
    this.task = operation().catch(() => {
      job.phase = "failed";
    });
  }

  private async start(
    command: Extract<
      Command,
      {
        /**
         * 任务类型。
         */
        action: "export" | "import";
      }
    >,
  ) {
    if (!this.config.directory) {
      return { status: 404 };
    }
    if (this.job && ["done", "failed"].includes(this.job.phase)) {
      await this.close();
    }
    if (this.job) {
      return { status: 409 };
    }
    const input = command.action === "import" ? command : undefined;
    if (input && input.size > this.config.maxBytes * 2 + 4 * 1024 ** 3) {
      return { status: 413 };
    }
    const id = randomUUID();
    const root = join(this.config.directory, ".better-eh-transfer", id);
    await mkdir(root, { mode: 0o700 });
    this.controller = new AbortController();
    const job: BackupJob = {
      id,
      root,
      phase: input ? "upload" : "prepare",
      mode: input?.mode,
      done: 0,
      total: input?.size ?? 0,
      signal: this.controller.signal,
    };
    this.job = job;
    this.expire();
    if (!input) {
      this.run(job, () => exportData(this.cache, job));
    }
    return state(job);
  }

  private async handle(command: Command, bytes?: Uint8Array) {
    if (command.action === "export" || command.action === "import") {
      return this.start(command);
    }
    const job = this.job;
    if (!job || command.id !== job.id) {
      return { status: 404 };
    }
    this.expire();
    switch (command.action) {
      case "read":
        return readChunk(job, command.offset);
      case "write": {
        if (
          !bytes?.length ||
          bytes.length > chunkSize ||
          job.phase !== "upload" ||
          command.offset !== job.done ||
          job.done + bytes.length > job.total
        ) {
          return { status: 400 };
        }
        await appendFile(join(job.root, "backup.zip"), bytes, { mode: 0o600 });
        job.done += bytes.length;
        break;
      }
      case "finish": {
        if (job.phase !== "upload" || job.done !== job.total) {
          return { status: 400 };
        }
        job.phase = "validate";
        job.done = 0;
        this.run(job, async () => {
          await validateArchive(job, this.config.maxBytes);
          job.phase = "prepare";
          job.total = job.done = 0;
          await this.cache.withSnapshot((snapshot) => installArchive(job, snapshot), true);
          job.phase = "done";
        });
        break;
      }
      case "close":
        await this.close();
        break;
    }
    return state(job);
  }

  async exchange(
    payload: unknown,
    bytes?: Uint8Array,
  ): Promise<{
    /**
     * 操作状态。
     */
    status: number;
    /**
     * 下载的分块。
     */
    bytes?: Uint8Array;
  }> {
    const command = commands.safeParse(payload).data;
    if (!command || (bytes && command.action !== "write")) {
      return { status: 400 };
    }
    if (this.busy) {
      return { status: 409 };
    }
    this.busy = true;
    try {
      return await this.handle(command, bytes);
    } catch {
      return { status: 500 };
    } finally {
      this.busy = false;
    }
  }
}
