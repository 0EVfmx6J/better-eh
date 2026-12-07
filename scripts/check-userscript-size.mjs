import { readFileSync } from "node:fs";

const limit = 1024 ** 2;
let licenseBlock;

for (const name of ["better-eh.user.js", "better-eh.min.user.js"]) {
  const file = readFileSync(new URL("../apps/userscript/dist/" + name, import.meta.url));
  const script = file.toString("utf8");
  const header = /^\/\/ ==UserScript==\r?\n([\s\S]*?)^\/\/ ==\/UserScript==\r?$/m.exec(script);
  if (header?.index !== 0 || /^\/\/\s*@require\b/m.test(header[1])) {
    throw new Error(name + " 必须以独立安装的脚本头开头，并内嵌全部运行依赖。");
  }
  const notices = /^\s*\/\*\r?\n \* Better EH 将以下依赖和授权说明一起放进单文件用户脚本。[\s\S]*?\*\//.exec(
    script.slice(header[0].length),
  )?.[0];
  if (!notices || !notices.includes("Permission is hereby granted") || !notices.includes("ISC License")) {
    throw new Error(name + " 的安装头后缺少第三方许可正文。");
  }
  if (licenseBlock !== undefined && licenseBlock !== notices) {
    throw new Error("可读版与压缩版的第三方许可段不一致。");
  }
  licenseBlock = notices;
  if (file.length > limit) {
    throw new Error(`${name} 为 ${file.length} B，超过 OpenUserJS 的 ${limit} B 上限。`);
  }
  console.log(`${name}：${file.length} / ${limit} B`);
}
