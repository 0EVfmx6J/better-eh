import { readFileSync } from "node:fs";
import { countVueLines } from "./code-lines.mjs";

function checkControlBlocks(context) {
  function check(block) {
    if (block?.type !== "BlockStatement") {
      return;
    }
    if (
      block.loc.start.line === block.loc.end.line ||
      block.loc.start.line === block.body[0]?.loc.start.line ||
      block.loc.end.line === block.body.at(-1)?.loc.end.line
    ) {
      context.report({ node: block, message: "请将大括号和块内的语句分行书写。" });
    }
  }

  function checkLoop(node) {
    check(node.body);
  }

  return {
    IfStatement(node) {
      check(node.consequent);
      check(node.alternate);
    },
    ForStatement: checkLoop,
    ForInStatement: checkLoop,
    ForOfStatement: checkLoop,
    WhileStatement: checkLoop,
    DoWhileStatement: checkLoop,
    TryStatement(node) {
      check(node.block);
      check(node.handler?.body);
      check(node.finalizer);
    },
    SwitchStatement(node) {
      const open = context.sourceCode.getTokenBefore(node.cases[0] ?? context.sourceCode.getLastToken(node));
      if (
        open.loc.start.line === (node.cases[0]?.loc.start.line ?? node.loc.end.line) ||
        node.loc.end.line === node.cases.at(-1)?.loc.end.line
      ) {
        context.report({ node, message: "请将 switch 的大括号和分支分行书写。" });
      }
    },
  };
}

function linesWithCode(sourceCode) {
  const comments = sourceCode.getAllComments();
  let remainder = sourceCode.text;
  // 用空白替换注释字符，保留语法树原来的行号。
  for (const comment of [...comments].reverse()) {
    const [start, end] = comment.range;
    remainder = remainder.slice(0, start) + remainder.slice(start, end).replace(/[^\r\n]/g, " ") + remainder.slice(end);
  }
  return remainder.split("\n").map((line) => Boolean(line.trim()));
}

function checkFunctionLines(context) {
  const code = linesWithCode(context.sourceCode);
  const functions = [];
  function enter(node) {
    const innerLines = new Set();
    const parent = functions.at(-1);
    if (parent && node.body) {
      // 嵌套函数声明只算在自身的行数内；回调边界所在的行仍可能包含外层表达式。
      const declaration = node.type === "FunctionDeclaration";
      const first = declaration ? node.loc.start.line : node.body.loc.start.line + 1;
      const last = declaration ? node.loc.end.line : node.body.loc.end.line - 1;
      for (let line = first; line <= last; line += 1) {
        parent.add(line);
      }
    }
    functions.push(innerLines);
  }

  function exit(node) {
    const innerLines = functions.pop();
    let length = 0;
    for (let line = node.loc.start.line; line <= node.loc.end.line; line += 1) {
      if (code[line - 1] && !innerLines.has(line)) {
        length += 1;
      }
    }
    if (length > 50) {
      context.report({ node, message: `函数有 ${length} 行代码，上限为 50 行。` });
    }
  }

  return {
    ArrowFunctionExpression: enter,
    "ArrowFunctionExpression:exit": exit,
    FunctionExpression: enter,
    "FunctionExpression:exit": exit,
    FunctionDeclaration: enter,
    "FunctionDeclaration:exit": exit,
  };
}

function leadingComment(sourceCode, node) {
  const comment = sourceCode.getCommentsBefore(node).at(-1);
  if (!comment || node.loc.start.line - comment.loc.end.line > 1) {
    return;
  }
  if (comment.type === "Line" && sourceCode.getTokenBefore(comment)?.loc.end.line === comment.loc.start.line) {
    return;
  }
  return comment;
}

function isJsdoc(comment) {
  return comment.type === "Block" && comment.value.startsWith("*");
}

function checkExportComments(context) {
  function check(node, description, requireJsdoc) {
    const comment = leadingComment(context.sourceCode, node);
    if (!comment || !/\p{Script=Han}/u.test(comment.value)) {
      context.report({ node, message: `请用中文说明${description}。` });
    } else if (!isJsdoc(comment) && (requireJsdoc || comment.type !== "Line")) {
      context.report({ loc: comment.loc, message: `请用多行 JSDoc 说明${description}。` });
    }
  }

  function checkExport(node) {
    const typeExport =
      node.exportKind === "type" ||
      isTypeDeclaration(node.declaration) ||
      node.specifiers?.some((specifier) => specifier.exportKind === "type");
    check(node, "这个导出的用途", typeExport);
  }

  function checkField(node) {
    check(node, "这个类型字段的用途", true);
  }

  return {
    ExportNamedDeclaration: checkExport,
    ExportDefaultDeclaration: checkExport,
    ExportAllDeclaration: checkExport,
    TSPropertySignature: checkField,
    TSMethodSignature: checkField,
    TSIndexSignature: checkField,
  };
}

function checkDeclarationComments(context) {
  function check(node) {
    if (node.parent.type === "ExportNamedDeclaration" || node.parent.type === "ExportDefaultDeclaration") {
      return;
    }
    const comment = leadingComment(context.sourceCode, node);
    if (!comment || isJsdoc(comment) || /^\s*(?:@ts-|(?:oxlint|eslint|oxfmt)-|#(?:end)?region\b)/.test(comment.value)) {
      return;
    }
    context.report({ loc: comment.loc, message: "内部声明可以省略注释，已有说明请使用多行 JSDoc。" });
  }

  return {
    TSInterfaceDeclaration: check,
    TSTypeAliasDeclaration: check,
    TSEnumDeclaration: check,
    TSDeclareFunction: check,
    FunctionDeclaration: check,
    ClassDeclaration: check,
    MethodDefinition: check,
    PropertyDefinition: check,
    VariableDeclaration(node) {
      if (
        node.parent.type === "Program" ||
        node.declarations.some(
          ({ init }) => init?.type === "ArrowFunctionExpression" || init?.type === "FunctionExpression",
        )
      ) {
        check(node);
      }
    },
    Property(node) {
      if (node.method) {
        check(node);
      }
    },
  };
}

function isTypeDeclaration(node) {
  return node?.type === "TSInterfaceDeclaration" || node?.type === "TSTypeAliasDeclaration";
}

function checkExportTypeLocation(context) {
  const filename = context.physicalFilename.replaceAll("\\", "/");
  const workspaceSource = /(?:^|\/)(packages|apps)\/([^/]+)\/src\/(.+)$/.exec(filename);
  if (!workspaceSource) {
    return {};
  }
  const [, workspace, name, sourcePath] = workspaceSource;
  const ui = workspace === "packages" && name === "ui";
  const typePath = ui ? /^[^/]+\/types\/[^/]+\.ts$/ : /^types\/[^/]+\.ts$/;
  if (typePath.test(sourcePath)) {
    return {};
  }

  function check(node, localTypes) {
    if (node.type !== "ExportNamedDeclaration" && node.type !== "ExportDefaultDeclaration") {
      return;
    }
    // 包入口可以重新导出其他模块的类型，只检查当前文件声明的类型。
    const exportsLocalType =
      !node.source &&
      (node.specifiers?.some((specifier) => localTypes.has(specifier.local?.name)) ||
        (node.declaration?.type === "Identifier" && localTypes.has(node.declaration.name)));
    if (isTypeDeclaration(node.declaration) || exportsLocalType) {
      const destination = ui ? "src/<目录>/types/<模块>.ts" : "src/types/<模块>.ts";
      context.report({ node, message: `请将导出的类型声明放到 ${destination}。` });
    }
  }

  return {
    Program(node) {
      const localTypes = new Set(node.body.filter(isTypeDeclaration).map((declaration) => declaration.id.name));
      for (const statement of node.body) {
        check(statement, localTypes);
      }
    },
  };
}

function composableFunctionNames(declaration) {
  if (declaration?.type === "FunctionDeclaration") {
    return [declaration.id?.name];
  }
  if (declaration?.type === "VariableDeclaration") {
    return declaration.declarations.map(({ id, init }) =>
      init?.type === "ArrowFunctionExpression" || init?.type === "FunctionExpression" ? id.name : undefined,
    );
  }
  return [undefined];
}

function exportedComposableNames(statements) {
  const localFunctions = new Set(statements.flatMap(composableFunctionNames).filter(Boolean));
  return statements.flatMap((statement) => {
    const { type, declaration, source, exportKind, specifiers } = statement;
    if (type === "ExportAllDeclaration") {
      return [undefined];
    }
    if (type !== "ExportDefaultDeclaration" && type !== "ExportNamedDeclaration") {
      return [];
    }
    if (source || exportKind === "type") {
      return [undefined];
    }
    if (type === "ExportDefaultDeclaration" && declaration.type === "Identifier") {
      return [localFunctions.has(declaration.name) ? declaration.name : undefined];
    }
    if (declaration) {
      return composableFunctionNames(declaration);
    }
    return specifiers.map(({ local, exported, exportKind }) =>
      exportKind !== "type" && local.name === exported.name && localFunctions.has(local.name) ? local.name : undefined,
    );
  });
}

function checkComposableExports(context) {
  const filename = context.physicalFilename.replaceAll("\\", "/");
  const match = /(?:^|\/)(?:packages|apps)\/[^/]+\/src\/composables\/(.+)\.[cm]?ts$/.exec(filename);
  if (!match) {
    return {};
  }
  const path = match[1].split("/");
  const name = path.pop();
  if (path.includes("types")) {
    return {};
  }
  return {
    Program(node) {
      const names = exportedComposableNames(node.body);
      if (names.length !== 1 || !names[0]) {
        context.report({ node, message: "每个 composables 文件必须且只能导出一个在本文件定义的方法。" });
        return;
      }
      if (names[0] !== name || !/^[a-z]+(?:[A-Z][a-z0-9]*)+$/.test(name)) {
        context.report({
          node,
          message: "composable 方法名应使用与文件名一致的小驼峰，以动词开头，难以命名时使用 use。",
        });
      }
    },
  };
}

function checkFunctionDoc(context) {
  const exported = new Map();
  const reportedThrows = new Set();
  const functionTypes = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

  function parameterName(parameter, index) {
    return parameter.name ?? parameter.left?.name ?? parameter.argument?.name ?? `options${index || ""}`;
  }

  function check(node, params, description) {
    const comment = leadingComment(context.sourceCode, node);
    const lines = comment?.value.split(/\r?\n/) ?? [];
    const names = lines.flatMap((line) => {
      const tag = /^\s*\*\s+@param\s+(\w+)\s+(.+)$/.exec(line);
      return tag && /\p{Script=Han}/u.test(tag[2]) ? [tag[1]] : [];
    });
    const returnLine = lines.findIndex((line) => /^\s*\*\s+@return\s+.*\p{Script=Han}/u.test(line));
    if (returnLine === -1 || params.some((param, index) => !names.includes(parameterName(param, index)))) {
      context.report({ node, message: `请给${description}补齐中文 @param 和 @return 说明。` });
    }
    const firstTag = lines.findIndex((line) => /^\s*\*\s+@(param|return|throws)\s/.test(line));
    if (firstTag > 0 && (lines[firstTag - 1]?.trim() !== "*" || lines[firstTag - 2]?.trim() === "*")) {
      context.report({ node, message: "JSDoc 的摘要和 @param 或 @return 之间需要留一行空白。" });
    }
    if (firstTag >= 0 && !lines.slice(0, firstTag).some((line) => /\p{Script=Han}/u.test(line))) {
      context.report({ node, message: "请先用中文概述这个方法的用途。" });
    }
    for (const [index, line] of lines.entries()) {
      if (
        /^\s*\*\s+@throws\b/.test(line) &&
        (index <= returnLine || returnLine === -1 || !/\p{Script=Han}/u.test(line))
      ) {
        context.report({ node, message: "@throws 要放在 @return 后面，并用中文说明何时抛出异常。" });
      }
    }
    return lines.some((line) => /^\s*\*\s+@throws\s+.*\p{Script=Han}/u.test(line));
  }

  function checkThrows(node) {
    const ancestors = context.sourceCode.getAncestors(node);
    for (let index = ancestors.length - 1; index >= 0; index -= 1) {
      const ancestor = ancestors[index];
      if (ancestor.type === "TryStatement" && ancestor.handler && ancestor.block === (ancestors[index + 1] ?? node)) {
        return;
      }
      if (!functionTypes.has(ancestor.type)) {
        continue;
      }
      const declaration = exported.get(ancestor);
      if (declaration && !declaration.hasThrows && !reportedThrows.has(declaration.node)) {
        reportedThrows.add(declaration.node);
        context.report({ node: declaration.node, message: "请在 @return 后用 @throws 说明什么情况下会抛出异常。" });
      }
      return;
    }
  }

  function checkDeclaration(node) {
    const declaration = node.declaration;
    if (declaration?.type === "FunctionDeclaration") {
      const hasThrows = check(node, declaration.params, "导出函数");
      exported.set(declaration, { node, hasThrows });
      return;
    }
    if (declaration?.type !== "VariableDeclaration") {
      return;
    }
    for (const item of declaration.declarations) {
      const init = item.init;
      if (init?.type === "ArrowFunctionExpression" || init?.type === "FunctionExpression") {
        const hasThrows = check(node, init.params, "导出方法");
        exported.set(init, { node, hasThrows });
      } else if (
        init?.type === "CallExpression" &&
        ["defineStore", "createTagDirectoryLoader"].includes(init.callee.name)
      ) {
        check(node, [], "导出方法");
      }
    }
  }

  function checkTypedMethod(node) {
    const ancestors = context.sourceCode.getAncestors(node);
    if (!ancestors.some((ancestor) => ancestor.type === "ExportNamedDeclaration")) {
      return;
    }
    const signature =
      node.type === "TSMethodSignature" ? node : (node.typeAnnotation?.typeAnnotation ?? node.typeAnnotation);
    if (signature?.type === "TSMethodSignature" || signature?.type === "TSFunctionType") {
      check(node.type === "TSTypeAliasDeclaration" ? node.parent : node, signature.params, "公开类型中的方法");
    }
  }

  return {
    ExportNamedDeclaration: checkDeclaration,
    ExportDefaultDeclaration: checkDeclaration,
    ThrowStatement: checkThrows,
    ReturnStatement(node) {
      const call = node.argument;
      const callee = call?.callee;
      if (call?.type === "CallExpression" && callee?.object?.name === "Promise" && callee.property?.name === "reject") {
        checkThrows(node);
      }
    },
    TSMethodSignature: checkTypedMethod,
    TSPropertySignature: checkTypedMethod,
    TSTypeAliasDeclaration: checkTypedMethod,
  };
}

function checkMultilineJsdoc(context) {
  return {
    Program() {
      for (const comment of context.sourceCode.getAllComments()) {
        if (!isJsdoc(comment)) {
          continue;
        }
        const lines = comment.value.split(/\r?\n/);
        const body = lines.slice(1, -1);
        if (
          lines[0].trim() !== "*" ||
          lines.at(-1).trim() ||
          !body.some((line) => /^\s*\*\s+\S/.test(line)) ||
          body.some((line) => !/^\s*\*(?:\s|$)/.test(line))
        ) {
          context.report({ loc: comment.loc, message: "多行 JSDoc 的 /** 和 */ 各占一行，正文每行用 * 开头。" });
        }
      }
    },
  };
}

function checkStringQuotes(context) {
  return {
    Literal(node) {
      if (typeof node.value === "string" && node.raw?.startsWith("'")) {
        context.report({ node, message: "字符串请用双引号。" });
      }
    },
  };
}

function isImport(node) {
  return node.type === "ImportDeclaration" || node.type === "TSImportEqualsDeclaration";
}

function checkImportSpacing(context) {
  return {
    Program({ body }) {
      for (const [index, statement] of body.entries()) {
        const next = body[index + 1];
        if (!isImport(statement) || !next || isImport(next)) {
          continue;
        }
        let last = statement;
        let token = context.sourceCode.getTokenAfter(last, { includeComments: true });
        while (token?.loc.start.line === last.loc.end.line && (token.type === "Line" || token.type === "Block")) {
          last = token;
          token = context.sourceCode.getTokenAfter(last, { includeComments: true });
        }
        if (token && token.loc.start.line !== last.loc.end.line + 2) {
          context.report({ node: statement, message: "最后一条 import 与后面的代码或注释之间需要留一个空行。" });
        }
      }
    },
  };
}

function checkFileLines(context) {
  return {
    Program(node) {
      if (context.physicalFilename.endsWith(".vue")) {
        const { length } = countVueLines(readFileSync(context.physicalFilename, "utf8"));
        report(node, length);
        return;
      }
      const code = linesWithCode(context.sourceCode);
      for (const statement of node.body) {
        if (isImport(statement)) {
          code.fill(false, statement.loc.start.line - 1, statement.loc.end.line);
        }
      }
      report(node, code.filter(Boolean).length);
    },
  };

  function report(node, length) {
    if (length > 500) {
      context.report({ node, message: `文件有 ${length} 行代码，上限为 500 行。` });
    }
  }
}

/**
 * 为 Oxlint 提供仓库自己的代码风格检查。
 */
export default {
  meta: { name: "project" },
  rules: {
    "control-block-lines": { create: checkControlBlocks },
    "function-lines": { create: checkFunctionLines },
    "export-comments": { create: checkExportComments },
    "declaration-comments": { create: checkDeclarationComments },
    "import-spacing": { create: checkImportSpacing },
    "export-type-location": { create: checkExportTypeLocation },
    "composable-exports": { create: checkComposableExports },
    "function-doc": { create: checkFunctionDoc },
    "multiline-jsdoc": { create: checkMultilineJsdoc },
    "string-quotes": { create: checkStringQuotes },
    "file-lines": { create: checkFileLines },
  },
};
