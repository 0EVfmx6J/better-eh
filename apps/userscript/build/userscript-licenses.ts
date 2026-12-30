import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { normalizePath, parseSync, type Plugin, type Rolldown } from "vite";

const licenseMarker = "__BETTER_EH_LICENSES_GZIP__";

interface StyleNotices {
  /**
   * 参与这份样式的依赖目录。
   */
  directories: Set<string>;
  /**
   * 从样式语法树移出的原文声明。
   */
  notices: Set<string>;
}

function isNotice(text: string): boolean {
  return (
    (text.startsWith("!") && !/^!\s*[@#]__(?:PURE|NO_SIDE_EFFECTS)__\s*$/.test(text)) ||
    /@(?:license|preserve)\b|\bcopyright\b/i.test(text)
  );
}

function packageDirectory(id: string): string | undefined {
  if (!id.startsWith("\0")) {
    return /^(.+\/node_modules\/(?:@[^/]+\/)?[^/?]+)/.exec(normalizePath(id))?.[1];
  }
}

function collectPackageFiles(directories: Set<string>): string[] {
  const groups = new Map<string, Set<string>>();
  for (const dir of directories) {
    const { name, version, license, repository } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const source = typeof repository === "string" ? repository : repository?.url;
    const url = source?.replace(/^git\+/, "").replace(/\.git$/, "");
    const label = [`${name}@${version} (${license})`, url].filter(Boolean).join(" — ");
    const files = readdirSync(dir, { withFileTypes: true })
      .filter(
        (file) => file.isFile() && /^(?:licen[cs]e|copying|notice|copyright(?:notice)?)(?:[._-]|$)/i.test(file.name),
      )
      .map((file) => file.name)
      .sort();
    if (!files.length) {
      throw new Error(`无法收集 ${label} 的许可文件：${dir}`);
    }
    for (const file of files) {
      const raw = readFileSync(join(dir, file), "utf8").replaceAll("\r\n", "\n").trim();
      // 部分 CopyrightNotice.txt 把同一份 LICENSE 包在装饰性注释里。
      const text = raw.replace(/^\/\*+\n([\s\S]*?)\n\*+\s*\*\/$/, "$1").trim();
      const names = groups.get(text) ?? new Set<string>();
      names.add(label);
      groups.set(text, names);
    }
  }
  return [...groups].map(([text, names]) => [...names].sort().join("\n") + "\n" + text).sort();
}

/**
 * 许可清单取决于实际打包的模块，等产物生成后再填入压缩文本。
 */
function packLicenses(thirdParty: string) {
  const read = (file: string) =>
    readFileSync(new URL("../../../" + file, import.meta.url), "utf8")
      .replaceAll("\r\n", "\n")
      .trimEnd();
  const notice = read("LICENSE");
  const header = [
    notice.split("\n\n")[0],
    "Distributed without warranty. See Better EH settings > Licenses and notices for the full terms.",
    "Source and build scripts for official releases (match @version): https://github.com/0EVfmx6J/better-eh/releases",
  ].join("\n");
  const texts = {
    notice,
    agpl: read("LICENSES/AGPL-3.0-only.txt"),
    mitnc: read("LICENSES/LicenseRef-MITNC-1.0.txt"),
    thirdParty,
  };
  const packed = gzipSync(JSON.stringify(texts), { level: 9 }).toString("base64");
  function attach(script: string) {
    const index = script.indexOf(licenseMarker);
    if (index === -1 || index !== script.lastIndexOf(licenseMarker)) {
      throw new Error("用户脚本需要唯一的许可资源占位符。");
    }
    return "/*\n" + header + "\n*/\n\n" + script.replace(licenseMarker, packed);
  }
  // 运行库单独分发，也要随附第三方许可。使用行注释，保留许可中可能出现的注释结束符。
  const runtimeHeader = [header, thirdParty].join("\n\n").replace(/^/gm, "// ");
  return { attach, runtimeHeader };
}

function extractScriptNotices(code: string, notices: Set<string>): string {
  const parsed = parseSync("userscript.js", code);
  if (parsed.errors.length) {
    throw new Error(parsed.errors.map((error) => error.message).join("\n"));
  }
  const parts: string[] = [];
  let previous = 0;
  for (const comment of parsed.comments) {
    if (isNotice(comment.value)) {
      notices.add(
        comment.value
          .replace(/^[!*]/, "")
          .replace(/^[ \t]*\*(?: |$)/gm, "")
          .trim(),
      );
      // 保留词法分隔及自动分号插入所需的换行，字符串和模板字面量不参与处理。
      parts.push(code.slice(previous, comment.start), /[\r\n\u2028\u2029]/.test(comment.value) ? "\n" : " ");
      previous = comment.end;
    }
  }
  return parts.join("") + code.slice(previous);
}

/**
 * 收集打入用户脚本的 JS 和 CSS 依赖的许可文件、附带通知与源码横幅。
 *
 * @return 样式编译钩子和生成安装脚本及运行库授权说明的方法。
 */
export function userscriptLicenses() {
  const styles = new Map<string, StyleNotices>();
  const plugin: Plugin = {
    name: "better-eh-style-licenses",
    apply: "build",
    config() {
      return {
        define: { "import.meta.env.BETTER_EH_LICENSES": JSON.stringify(licenseMarker) },
        css: {
          postcss: {
            plugins: [
              {
                postcssPlugin: "better-eh-style-licenses",
                OnceExit(root, { result }) {
                  const from = result.opts.from;
                  if (!from) {
                    return;
                  }
                  const notices = new Set<string>();
                  const directories = new Set<string>();
                  root.walkComments((comment) => {
                    if (isNotice(comment.text)) {
                      notices.add(comment.text.replace(/^!\s*/, "").trim());
                      const source = comment.source?.input.file;
                      const dir = source && packageDirectory(source);
                      if (dir) {
                        directories.add(dir);
                      }
                      // Tailwind 生成的横幅以项目样式表为来源，从同一目录解析实际使用的包。
                      if (/^!\s*tailwindcss v/.test(comment.text)) {
                        directories.add(dirname(createRequire(from).resolve("tailwindcss/package.json")));
                      }
                      comment.remove();
                    }
                  });
                  styles.set(normalizePath(from), { notices, directories });
                },
              },
            ],
          },
        },
      };
    },
  };
  function collect(chunks: Rolldown.OutputChunk[], main: string, runtime: string, attribution: string) {
    const directories = new Set<string>();
    const notices = new Set<string>();
    for (const chunk of chunks) {
      for (const [id, module] of Object.entries(chunk.modules)) {
        if (module.renderedLength > 0) {
          const dir = packageDirectory(id);
          if (dir) {
            directories.add(dir);
          }
          const style = styles.get(normalizePath(id));
          style?.notices.forEach((text) => notices.add(text));
          style?.directories.forEach((path) => directories.add(path));
        }
      }
    }
    const code = extractScriptNotices(main, notices);
    const dependencies = extractScriptNotices(runtime, notices);
    const sections = [attribution, ...collectPackageFiles(directories), ...[...notices].sort()];
    const { attach, runtimeHeader } = packLicenses(sections.join("\n\n"));
    return { code, attach, runtime: runtimeHeader + "\n\n" + dependencies };
  }
  return { plugin, collect };
}
