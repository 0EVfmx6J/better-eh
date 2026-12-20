import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const limit = 1024 ** 2;
const expression = "AGPL-3.0-only OR LicenseRef-MITNC-1.0";
const licenseFiles = ["LICENSE", "LICENSES/AGPL-3.0-only.txt", "LICENSES/LicenseRef-MITNC-1.0.txt"];
const licenses = licenseFiles.map((file) =>
  readFileSync(new URL("../" + file, import.meta.url), "utf8")
    .replaceAll("\r\n", "\n")
    .trimEnd(),
);
if (
  !licenses[0].includes("SPDX-License-Identifier: " + expression) ||
  !licenses[1].includes("GNU AFFERO GENERAL PUBLIC LICENSE") ||
  !licenses[2].includes("MIT + NO CLAUDE License (MITNC-1.0)")
) {
  throw new Error("项目双授权声明或许可正文不完整。");
}
let licenseBlock;

for (const name of ["better-eh.user.js", "better-eh.min.user.js"]) {
  const file = readFileSync(new URL("../apps/userscript/dist/" + name, import.meta.url));
  const script = file.toString("utf8");
  const header = /^\/\/ ==UserScript==\r?\n([\s\S]*?)^\/\/ ==\/UserScript==\r?$/m.exec(script);
  if (header?.index !== 0 || /^\/\/\s*@require\b/m.test(header[1])) {
    throw new Error(name + " 必须以独立安装的脚本头开头，并内嵌全部运行依赖。");
  }
  const declared = header[1].match(/^\/\/\s*@licen[cs]e\b.*$/gm);
  if (declared?.length !== 1 || declared[0] !== "// @license AGPL-3.0-only") {
    throw new Error(name + " 的脚本头必须声明 AGPL-3.0-only。");
  }
  const body = script.slice(header[0].length).replaceAll("\r\n", "\n");
  const project = /^\s*\/\*[\s\S]*?\*\//.exec(body)?.[0];
  if (
    !project?.includes("SPDX-License-Identifier: " + expression) ||
    !project.includes("https://github.com/0EVfmx6J/better-eh/releases")
  ) {
    throw new Error(name + " 缺少双授权标识或源码入口。");
  }
  const resources = body.matchAll(/["'`](H4sI[A-Za-z0-9+/]+={0,2})["'`]/g);
  let data;
  for (const [, packed] of resources) {
    const text = gunzipSync(Buffer.from(packed, "base64")).toString("utf8");
    if (text.startsWith("{") && text.includes(expression)) {
      data = text;
      break;
    }
  }
  if (!data) {
    throw new Error(name + " 缺少离线许可资源。");
  }
  const { notice, agpl, mitnc, thirdParty } = JSON.parse(data);
  if (notice !== licenses[0] || agpl !== licenses[1] || mitnc !== licenses[2]) {
    throw new Error(name + " 的许可文本与仓库不一致。");
  }
  if (!thirdParty.includes("Permission is hereby granted") || !thirdParty.includes("ISC License")) {
    throw new Error(name + " 缺少第三方许可正文。");
  }
  if (licenseBlock !== undefined && licenseBlock !== data) {
    throw new Error("可读版与压缩版的许可段不一致。");
  }
  licenseBlock = data;
  if (file.length > limit) {
    throw new Error(`${name} 为 ${file.length} B，超过 OpenUserJS 的 ${limit} B 上限。`);
  }
  console.log(`${name}：${file.length} / ${limit} B`);
}
