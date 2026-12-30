import { deepStrictEqual } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { Script } from "node:vm";
import { gunzipSync } from "node:zlib";
import manifest from "../apps/userscript/package.json" with { type: "json" };
import { messages } from "../packages/ui/src/locales/index.ts";

const userscriptLimit = 1024 ** 2;
const dist = new URL("../apps/userscript/dist/", import.meta.url);
const tag = process.env.BETTER_EH_RELEASE_TAG ?? "v" + manifest.version;
const repository = "https://github.com/0EVfmx6J/better-eh";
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

function readAsset(name) {
  const file = readFileSync(new URL(name, dist));
  if (!file.length) {
    throw new Error(name + " 不能为空。");
  }
  if (file.includes("__BETTER_EH_LICENSES__") || file.includes("__BETTER_EH_MESSAGES__")) {
    throw new Error(name + " 尚有未填入的构建资源。");
  }
  return file;
}

function packedTexts(code) {
  const blocks = code.matchAll(/["'`](H4sI[A-Za-z0-9+/]+={0,2})["'`]/g);
  return Array.from(blocks, ([, data]) => gunzipSync(Buffer.from(data, "base64")).toString("utf8"));
}

function checkRuntimeResources(modules, source) {
  deepStrictEqual(structuredClone(modules.messages), messages, "运行库词表应与所有语言的原始词条一致。");
  const { app, pull } = modules.styles;
  if (
    !app.includes(".settings-page") ||
    !app.includes(".eh-app") ||
    !pull.includes(".cord") ||
    !pull.includes(".handle")
  ) {
    throw new Error("运行库缺少增强界面或原站拉环的样式。");
  }
  const texts = structuredClone(modules.readLicenses());
  const { notice, agpl, mitnc, thirdParty } = texts;
  deepStrictEqual([notice, agpl, mitnc], licenses, "运行库中的许可文本与仓库不一致。");
  if (
    !thirdParty.includes("Permission is hereby granted") ||
    !thirdParty.includes("ISC License") ||
    source.split("Better EH · Third-party notices").length !== 2
  ) {
    throw new Error("运行库应保留唯一一份可读的第三方许可与署名。");
  }
  const styles = [app, pull].sort();
  deepStrictEqual(packedTexts(source).sort(), styles, "运行库只应压缩两份内联样式。");
  return { styles, licenses: texts };
}

function checkRuntime() {
  const files = readdirSync(dist).filter((name) => name.startsWith("better-eh.runtime."));
  if (files.length !== 1 || ![manifest.version, "v" + manifest.version].includes(tag)) {
    throw new Error("必须生成唯一的运行库，发布标签须匹配脚本版本。");
  }
  const [name] = files;
  const file = readAsset(name);
  console.log(`${name}：${file.length} B`);
  const digest = createHash("sha256").update(file).digest("hex");
  if (name !== `better-eh.runtime.${digest.slice(0, 16)}.js`) {
    throw new Error("运行库文件名和 SHA-256 不匹配。");
  }
  const source = file.toString("utf8");
  if (!source.includes(expression) || source.includes("// ==UserScript==")) {
    throw new Error("运行库应包含授权说明，并作为普通 JavaScript 分发。");
  }
  const context = { atob, TextDecoder };
  new Script(source, { filename: name }).runInNewContext(context, { timeout: 5000 });
  const { id, modules } = context.BetterEhRuntime;
  const resources = checkRuntimeResources(modules, source);
  return {
    id,
    source,
    ...resources,
    require: `// @require ${repository}/releases/download/${tag}/${name}#sha256=${digest}`,
  };
}

/**
 * 只运行到注册 DOMContentLoaded 为止，避免在构建检查中加载站点或操作本地数据。
 */
function checkStartup(source, expected) {
  const listeners = [];
  const document = {
    readyState: "loading",
    createElement: () => ({}),
    addEventListener(event, listener) {
      listeners.push([event, typeof listener]);
    },
  };
  new Script(`(function () {\n${source}\n})();`).runInNewContext(
    { document, TextDecoder, TextEncoder, atob, btoa, URL, AbortController, structuredClone, setTimeout, clearTimeout },
    { timeout: 5000 },
  );
  deepStrictEqual(listeners, expected ? [["DOMContentLoaded", "function"]] : [], "用户脚本启动状态不符合预期。");
}

function checkRequirements(header, body, standalone, runtime) {
  const requires = header.match(/^\/\/\s*@require\b.*$/gm) ?? [];
  deepStrictEqual(requires, standalone ? [] : [runtime.require], "脚本引用的运行库地址或校验值错误。");
  if (body.includes("Better EH · Third-party notices") || body.includes(messages.en["settings.general.description"])) {
    throw new Error("安装脚本不应重复内嵌明文许可或界面词表。");
  }
  if (standalone) {
    if (body.includes("BetterEhRuntime")) {
      throw new Error("压缩版必须能独立启动。");
    }
    const packed = packedTexts(body);
    const data = packed.filter((text) => text.startsWith("{")).map((text) => JSON.parse(text));
    deepStrictEqual(data.length, 2, "压缩版应只包含一份词表和一份许可数据。");
    deepStrictEqual(
      data.find((item) => item.en),
      messages,
      "压缩版必须以 gzip + Base64 内嵌完整词表。",
    );
    deepStrictEqual(
      data.find((item) => item.notice),
      runtime.licenses,
      "压缩版必须以 gzip + Base64 内嵌相同的许可正文。",
    );
    deepStrictEqual(packed.filter((text) => !text.startsWith("{")).sort(), runtime.styles, "两种版本的样式不一致。");
    checkStartup(body, true);
    return;
  }
  if (packedTexts(body).length || body.includes(".cord{") || body.includes(".settings-page{")) {
    throw new Error("可读版主脚本不应重复内嵌运行库资源。");
  }
  if (!/^[\da-f]{16}$/.test(runtime.id) || !body.includes(runtime.id)) {
    throw new Error("可读版与运行库的内容标识不一致。");
  }
  // 模拟脚本管理器先拼接 @require 再执行主脚本，同时检查缺失和错配时是否安全退出。
  checkStartup(runtime.source + "\n" + body, true);
  checkStartup(body, false);
  checkStartup("var BetterEhRuntime = { id: 0 };\n" + body, false);
}

const runtime = checkRuntime();

for (const name of ["better-eh.user.js", "better-eh.min.user.js"]) {
  const file = readAsset(name);
  if (file.length > userscriptLimit) {
    throw new Error(`${name} 为 ${file.length} B，超过 ${userscriptLimit} B 上限。`);
  }
  console.log(`${name}：${file.length} / ${userscriptLimit} B`);
  const script = file.toString("utf8");
  const header = /^\/\/ ==UserScript==\r?\n([\s\S]*?)^\/\/ ==\/UserScript==\r?$/m.exec(script);
  if (header?.index !== 0 || /^\/\/ @version (\S+)$/m.exec(header[1])?.[1] !== manifest.version) {
    throw new Error(name + " 缺少安装头或版本不一致。");
  }
  const declared = header[1].match(/^\/\/\s*@licen[cs]e\b.*$/gm);
  if (declared?.length !== 1 || declared[0] !== "// @license AGPL-3.0-only") {
    throw new Error(name + " 的脚本头必须声明 AGPL-3.0-only。");
  }
  const body = script.slice(header[0].length).replaceAll("\r\n", "\n");
  checkRequirements(header[1], body, name.endsWith(".min.user.js"), runtime);
  const project = /^\s*\/\*[\s\S]*?\*\//.exec(body)?.[0];
  if (
    !project?.includes("SPDX-License-Identifier: " + expression) ||
    !project.includes("https://github.com/0EVfmx6J/better-eh/releases")
  ) {
    throw new Error(name + " 缺少双授权标识或源码入口。");
  }
}
