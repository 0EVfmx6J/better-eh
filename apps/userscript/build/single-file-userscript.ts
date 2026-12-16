import { posix } from "node:path";
import { rolldown } from "rolldown";
import type { Plugin, Rolldown } from "vite";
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

async function linkScript(
  entry: string,
  modules: Map<string, Rolldown.OutputChunk>,
  outputOptions: Rolldown.OutputOptions,
  externalVendor?: string,
) {
  const linked = await rolldown({
    input: entry,
    preserveEntrySignatures: "strict",
    experimental: { attachDebugInfo: "none" },
    plugins: [
      {
        name: "better-eh-generated-chunks",
        resolveId(source, importer) {
          const id = importer ? posix.join(posix.dirname(importer), source) : source;
          return id === externalVendor ? { id: "vendor", external: true } : id;
        },
        load(id) {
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
      globals: { vendor: "BetterEhVendor" },
      minify: {
        compress: { target: targets, keepNames: { function: true, class: true }, joinVars: false, sequences: false },
        mangle: false,
        codegen: { removeWhitespace: false },
      },
      comments: { legal: true },
    },
    vendor?.fileName,
  );
  if (!vendor) {
    return { readable: main, compressed };
  }
  const dependencies = await linkScript(vendor.fileName, modules, {
    name: "BetterEhVendor",
    minify,
    comments: { legal: true },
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
