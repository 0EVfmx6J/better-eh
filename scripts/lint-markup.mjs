import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { countMarkupLines, countVueLines } from "./code-lines.mjs";

function checkDirectory(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== "dist" && !entry.name.startsWith(".")) {
        checkDirectory(file);
      }
      continue;
    }
    if (!/\.(css|html|vue)$/.test(entry.name)) {
      continue;
    }
    const source = readFileSync(file, "utf8");
    const vue = entry.name.endsWith(".vue") ? countVueLines(source) : undefined;
    if (vue?.hasScript) {
      continue;
    }
    const lines = vue?.length ?? countMarkupLines(source);
    if (lines > 500) {
      console.error(`${file}: 有 ${lines} 行代码，上限为 500 行。`);
      process.exitCode = 1;
    }
  }
}

checkDirectory(".");
