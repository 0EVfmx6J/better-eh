/**
 * 统计 HTML 或 CSS 去掉注释后仍有内容的行数。
 *
 * @param source 待统计的 HTML 或 CSS 源文本。
 * @return 扣除空行和注释后的代码行数。
 */
export function countMarkupLines(source) {
  return source
    .replace(/<!--[^]*?-->|\/\*[^]*?\*\//g, (comment) => comment.replace(/[^\r\n]/g, ""))
    .split(/\r?\n/)
    .filter((line) => line.trim()).length;
}
import { createRequire } from "node:module";

/**
 * 使用用户脚本构建时已经安装的 Vue 和 TypeScript 解析器。
 */
const requireFromApp = createRequire(new URL("../apps/userscript/package.json", import.meta.url));

function countScriptLines(source, language) {
  const ts = requireFromApp("typescript");
  const script = ts.createSourceFile(`component.${language ?? "js"}`, source, ts.ScriptTarget.Latest);
  const codeLines = new Set();
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isImportEqualsDeclaration(node) || ts.isJSDoc(node)) {
      return;
    }
    const children = node.getChildren(script);
    if (children.length) {
      for (const child of children) {
        visit(child);
      }
      return;
    }
    const start = script.getLineAndCharacterOfPosition(node.getStart(script)).line;
    const end = script.getLineAndCharacterOfPosition(node.getEnd()).line;
    for (let line = start; line <= end; line += 1) {
      codeLines.add(line);
    }
  }
  visit(script);
  return source.split(/\r?\n/).filter((line, index) => line.trim() && codeLines.has(index)).length;
}

/**
 * 统计整个 Vue 组件的代码行数，包括模板、样式和两种脚本块。
 *
 * @param source Vue 组件的完整源文本。
 * @return 文件的有效代码行数、脚本状态和用于检查块间距的组件描述。
 */
export function countVueLines(source) {
  const { parse } = requireFromApp("vue/compiler-sfc");
  const { descriptor } = parse(source, { ignoreEmpty: false });
  const scripts = [descriptor.script, descriptor.scriptSetup].filter(Boolean);
  let markup = source;
  let codeLines = 0;
  for (const script of scripts.toSorted((first, second) => second.loc.start.offset - first.loc.start.offset)) {
    const { start, end } = script.loc;
    markup = markup.slice(0, start.offset) + markup.slice(end.offset);
    codeLines += countScriptLines(script.content, script.lang);
  }
  return {
    length: countMarkupLines(markup) + codeLines,
    hasScript: scripts.some((script) => script.content.trim()),
    descriptor,
  };
}
