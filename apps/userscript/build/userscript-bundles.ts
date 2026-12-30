import { createHash } from "node:crypto";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { createParser } from "@intlify/message-compiler";
import { rolldown } from "rolldown";
import { normalizePath, parseSync, type Plugin, type Rolldown } from "vite";
import { messages } from "../../../packages/ui/src/locales/index.ts";
import { userscriptLicenses } from "./userscript-licenses.ts";

type Metadata = Record<string, string | string[] | boolean | Record<string, string>>;

function userscriptHeader(metadata: Metadata): string {
  const lines = ["// ==UserScript=="];
  for (const [key, value] of Object.entries(metadata)) {
    if (typeof value === "boolean") {
      if (value) {
        lines.push("// @" + key);
      }
    } else if (typeof value === "string" || Array.isArray(value)) {
      for (const item of typeof value === "string" ? [value] : value) {
        lines.push(`// @${key} ${item}`);
      }
    } else {
      for (const [locale, item] of Object.entries(value)) {
        const field = locale ? `${key}:${locale}` : key;
        lines.push(`// @${field} ${item}`);
      }
    }
  }
  return [...lines, "// ==/UserScript=="].join("\n");
}

function inlineStyle(code: string) {
  const statement = parseSync("style.js", code).program.body[0];
  if (
    statement?.type === "ExportDefaultDeclaration" &&
    statement.declaration.type === "Literal" &&
    typeof statement.declaration.value === "string"
  ) {
    return statement.declaration.value;
  }
  throw new Error("无法读取 Vite 生成的内联样式。");
}

/**
 * 只校验词条和插值语法。两个版本都直接使用 Vue I18n 的原始字符串词表。
 */
function validateMessages() {
  const keys = Object.keys(messages.en) as (keyof typeof messages.en)[];
  for (const [language, dictionary] of Object.entries(messages)) {
    if (Object.keys(dictionary).length !== keys.length) {
      throw new Error(language + " 的词条数与英语词表不一致。");
    }
    for (const key of keys) {
      const text = dictionary[key];
      if (typeof text !== "string") {
        throw new Error(language + " 缺少词条 " + key);
      }
      createParser({
        onError(error) {
          throw new Error(language + " 的词条 " + key + " 无效：" + error.message);
        },
      }).parse(text);
    }
  }
}

function packStyle(code: string, id: string) {
  if (!normalizePath(id).endsWith("/packages/ui/src/style.css?inline")) {
    return;
  }
  const packed = gzipSync(inlineStyle(code), { level: 9 }).toString("base64");
  const helper = normalizePath(fileURLToPath(new URL("../src/unpack-text.ts", import.meta.url)));
  return `import { unpackText } from ${JSON.stringify(helper)}; export default unpackText("${packed}");`;
}

async function linkScript(
  entry: string,
  modules: Map<string, Rolldown.OutputChunk>,
  outputOptions: Rolldown.OutputOptions,
  externalRuntime?: Rolldown.OutputChunk,
) {
  const linked = await rolldown({
    input: entry,
    preserveEntrySignatures: "strict",
    experimental: { attachDebugInfo: "none" },
    plugins: [
      {
        name: "better-eh-generated-chunks",
        resolveId(source, importer) {
          return importer ? posix.join(posix.dirname(importer), source) : source;
        },
        load(id) {
          if (id === externalRuntime?.fileName) {
            // 共享依赖只解构一次，避免每个 Vue 模板调用都生成相同的命名空间访问。
            const fields = externalRuntime.exports.map((name) => name + ": _" + name);
            const exports = externalRuntime.exports.map((name) => "_" + name + " as " + name);
            return `const { ${fields.join(", ")} } = BetterEhRuntime.modules; export { ${exports.join(", ")} };`;
          }
          return modules.get(id)?.code ?? this.error(`用户脚本引用了未打包的模块：${id}`);
        },
      },
    ],
  });
  try {
    const { output } = await linked.generate({ format: "iife", codeSplitting: false, ...outputOptions });
    return output[0].code;
  } finally {
    await linked.close();
  }
}

async function linkUserscripts(entry: Rolldown.OutputChunk, chunks: Rolldown.OutputChunk[], targets: string[]) {
  const modules = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const runtime = chunks.find((chunk) => chunk.name === "runtime");
  if (!runtime || runtime.imports.length || runtime.dynamicImports.length || !runtime.exports.includes("messages")) {
    throw new Error("运行库必须包含界面词表，并且能在主脚本之前独立加载。");
  }
  const compressed = await linkScript(entry.fileName, modules, {
    minify: { compress: { target: targets }, mangle: true },
    comments: false,
  });
  const comments = { legal: true, annotation: false, jsdoc: false };
  // 可读版和运行库均保留变量名与排版。主脚本只从运行库中解构实际用到的导出。
  const main = await linkScript(
    entry.fileName,
    modules,
    {
      minify: {
        compress: { target: targets, keepNames: { function: true, class: true }, joinVars: false, sequences: false },
        mangle: false,
        codegen: { removeWhitespace: false },
      },
      comments,
    },
    runtime,
  );
  const dependencies = await linkScript(runtime.fileName, modules, { name: "modules", comments });
  return { main, dependencies, compressed };
}

function sha256(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

function runtimeAsset(runtime: string, metadata: Metadata) {
  const version = String(metadata.version);
  const tag = process.env.BETTER_EH_RELEASE_TAG ?? "v" + version;
  if (tag !== version && tag !== "v" + version) {
    throw new Error("发布标签与运行库版本不匹配。");
  }
  // 内容标识用于检测管理器里的旧缓存，完整文件摘要交由支持 SRI 的管理器核验。
  const id = sha256(runtime).slice(0, 16);
  const source = `var BetterEhRuntime = (function () {\n"use strict";\n${runtime}\nreturn { id: "${id}", modules };\n})();\n`;
  const digest = sha256(source);
  const fileName = `better-eh.runtime.${digest.slice(0, 16)}.js`;
  const url = `${metadata.homepageURL}/releases/download/${tag}/${fileName}#sha256=${digest}`;
  return { id, source, fileName, url };
}

/**
 * 生成可读版、同版本运行库以及独立安装的压缩版。
 *
 * @param metadata 安装权限、站点匹配规则及脚本信息。
 * @param attribution 随代码分发的授权说明。
 * @param targets 压缩依赖时须兼容的浏览器版本。
 * @return 收集样式许可并生成用户脚本和运行库的构建插件。
 */
export function userscriptBundles(metadata: Metadata, attribution: string, targets: string[]): Plugin[] {
  const licenses = userscriptLicenses();
  return [
    licenses.plugin,
    {
      name: "better-eh-userscripts",
      enforce: "post",
      buildStart: validateMessages,
      transform: packStyle,
      async generateBundle(_options, bundle) {
        const chunks = Object.values(bundle).filter((file) => file.type === "chunk");
        const entry = chunks.find((chunk) => chunk.isEntry);
        if (!entry) {
          this.error("没有生成用户脚本入口。");
        }
        const scripts = await linkUserscripts(entry, chunks, targets);
        const { code, attach, runtime } = licenses.collect(chunks, scripts.main, scripts.dependencies, attribution);
        for (const chunk of chunks) {
          if (chunk !== entry) {
            delete bundle[chunk.fileName];
          }
        }
        const compressed = userscriptHeader(metadata) + "\n\n" + attach(scripts.compressed);
        if (entry.fileName.endsWith(".min.user.js")) {
          entry.code = compressed;
          return;
        }
        const asset = runtimeAsset(runtime, metadata);
        const header = userscriptHeader({ ...metadata, require: asset.url });
        const guard = `if (typeof BetterEhRuntime === "undefined" || BetterEhRuntime?.id !== "${asset.id}") {
    console.warn("Better EH runtime missing or outdated. Reinstall the script or use better-eh.min.user.js.");
    return;
  }`;
        entry.code = header + "\n\n" + attach(`(function () {\n"use strict";\n  ${guard}\n${code}\n})();\n`);
        this.emitFile({ type: "asset", fileName: asset.fileName, source: asset.source });
        this.emitFile({ type: "asset", fileName: "better-eh.min.user.js", source: compressed });
      },
    },
  ];
}
