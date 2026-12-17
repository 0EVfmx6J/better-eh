import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { baseCompile } from "@intlify/message-compiler";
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
 * 所有语言按同一键表预编译，运行时只保留 Vue I18n 的消息解释器。
 */
function compileMessages() {
  const keys = Object.keys(messages.en) as (keyof typeof messages.en)[];
  const locales = Object.entries(messages).map(([language, dictionary]) => {
    if (Object.keys(dictionary).length !== keys.length) {
      throw new Error(language + " 的词条数与英语词表不一致。");
    }
    const values = keys.map((key) => {
      const text = dictionary[key];
      if (typeof text !== "string") {
        throw new Error(language + " 缺少词条 " + key);
      }
      return baseCompile(text, { jit: true, minify: true, location: false }).ast;
    });
    return [language, values];
  });
  return JSON.stringify([keys, locales]);
}

function packResource(code: string, id: string) {
  const resource = normalizePath(id);
  const locale = resource.endsWith("/packages/ui/src/locales/index.ts");
  if (!locale && !resource.endsWith("/packages/ui/src/style.css?inline")) {
    return;
  }
  const text = locale ? compileMessages() : inlineStyle(code);
  const packed = gzipSync(text, { level: 9 }).toString("base64");
  const helper = normalizePath(fileURLToPath(new URL("../src/unpack-text.ts", import.meta.url)));
  const unpack = locale ? "unpackMessages" : "unpackText";
  const declaration = locale ? "export const messages =" : "export default";
  return `import { ${unpack} } from ${JSON.stringify(helper)}; ${declaration} ${unpack}("${packed}");`;
}

async function linkScript(
  entry: string,
  modules: Map<string, Rolldown.OutputChunk>,
  outputOptions: Rolldown.OutputOptions,
  externalVendor?: Rolldown.OutputChunk,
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
          if (id === externalVendor?.fileName) {
            // 共享依赖只解构一次，避免每个 Vue 模板调用都生成相同的命名空间访问。
            const bindings = externalVendor.exports.map((name) => "_" + name);
            const fields = externalVendor.exports.map((name, index) => name + ": " + bindings[index]);
            const exports = externalVendor.exports.map((name, index) => bindings[index] + " as " + name);
            return `const { ${fields.join(", ")} } = BetterEhVendor; export { ${exports.join(", ")} };`;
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
  const vendor = chunks.find((chunk) => chunk.name === "vendor");
  const minify = { compress: { target: targets }, mangle: true };
  const compressed = await linkScript(entry.fileName, modules, { minify, comments: false });
  // 可读版分段生成以保留第三方代码的压缩排版。依赖对象只在同一安装文件内部可见。
  // 可读版也消除冗余表达式，保留函数名、变量名、独立语句和缩进。
  const main = await linkScript(
    entry.fileName,
    modules,
    {
      minify: {
        compress: { target: targets, keepNames: { function: true, class: true }, joinVars: false, sequences: false },
        mangle: false,
        codegen: { removeWhitespace: false },
      },
      comments: { legal: true, annotation: false, jsdoc: false },
    },
    vendor,
  );
  if (!vendor) {
    return { readable: main, compressed };
  }
  const dependencies = await linkScript(vendor.fileName, modules, {
    name: "BetterEhVendor",
    minify,
    comments: { legal: true, annotation: false, jsdoc: false },
  });
  return { readable: `(function () {\n"use strict";\n${dependencies}\n${main}\n})();\n`, compressed };
}

/**
 * 给最终脚本添加安装头和授权说明，可读版先压缩第三方模块再合入同一作用域。
 *
 * @param metadata 安装权限、站点匹配规则及脚本信息。
 * @param attribution 随代码分发的授权说明。
 * @param targets 压缩依赖时须兼容的浏览器版本。
 * @return 收集样式许可并生成独立用户脚本的构建插件。
 */
export function singleFileUserscript(metadata: Metadata, attribution: string, targets: string[]): Plugin[] {
  const licenses = userscriptLicenses();
  return [
    licenses.plugin,
    {
      name: "better-eh-single-file",
      enforce: "post",
      transform: packResource,
      async generateBundle(_options, bundle) {
        const chunks = Object.values(bundle).filter((file) => file.type === "chunk");
        const entry = chunks.find((chunk) => chunk.isEntry);
        if (!entry) {
          this.error("没有生成用户脚本入口。");
        }
        const scripts = await linkUserscripts(entry, chunks, targets);
        const { code: readable, header: notices } = licenses.collect(chunks, scripts.readable, attribution);
        for (const chunk of chunks) {
          if (chunk !== entry) {
            delete bundle[chunk.fileName];
          }
        }
        const header = userscriptHeader(metadata) + "\n\n" + notices + "\n\n";
        const compressed = header + scripts.compressed;
        if (entry.fileName.endsWith(".min.user.js")) {
          entry.code = compressed;
        } else {
          entry.code = header + readable;
          this.emitFile({
            type: "asset",
            fileName: entry.fileName.replace(/\.user\.js$/, ".min.user.js"),
            source: compressed,
          });
        }
      },
    },
  ];
}
