import { createServer } from "./server.ts";

const host = process.env.BETTER_EH_SYNC_HOST ?? "127.0.0.1";
const port = Number(process.env.BETTER_EH_SYNC_PORT ?? 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("BETTER_EH_SYNC_PORT 必须是 1 到 65535 之间的整数。");
}

const server = await createServer();
server.enableShutdownHooks(["SIGINT", "SIGTERM"]);

try {
  await server.listen({ host, port });
  const address = await server.getUrl();
  console.log(`Better EH 同步服务已监听 ${address}`);
} catch (error) {
  await server.close();
  throw error;
}
