import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig, type Plugin } from "vite";
import monkey from "vite-plugin-monkey";
import { ehMatchPatterns, ehTagCountHosts } from "@better-eh/site-eh/metadata";
import { nhMatchPatterns } from "@better-eh/site-nh/metadata";
import manifest from "./package.json" with { type: "json" };
import { originImageHosts } from "./src/load-origin-image.ts";

const attribution = `/*
 * Better EH 将以下依赖和授权说明一起放进单文件用户脚本。
 * Vue 3.5.45 — https://github.com/vuejs/core
 * Pinia 4.1.0 — https://github.com/vuejs/pinia
 * @vueuse/core 15.0.0 — https://github.com/vueuse/vueuse
 * @vueuse/motion 3.0.3 — https://github.com/vueuse/motion
 * @lucide/vue 1.75.0 — https://github.com/lucide-icons/lucide
 * es-toolkit 1.53.2 — https://github.com/toss/es-toolkit
 * fflate 0.8.3 — https://github.com/101arrowz/fflate (MIT)
 * EH 标签翻译来自 EhTagTranslation Database 贡献者，版本为 v7.30120.1。
 * https://github.com/EhTagTranslation/Database — CC BY-NC-SA 3.0 CN
 * https://creativecommons.org/licenses/by-nc-sa/3.0/cn/
 * EH 标签频次由 mokurin000/e-hentai-tag-count 提供，使用时直接读取 GitHub Releases。
 * https://github.com/mokurin000/e-hentai-tag-count
 * nHentai 标签翻译来自 lgou2w / L2 Studio，使用 @l2studio/nhentai-tags 0.3.5。
 * https://github.com/l2studio/nhentai-tags — 软件包采用 Apache-2.0，翻译数据采用 CC BY-SA 3.0。
 * https://creativecommons.org/licenses/by-sa/3.0/ — 中文标签按需加载。
 *
 * fflate license
 * Copyright (c) 2026 Arjun Barrett
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */`;

function injectAttribution(code: string): string {
  return code.replace(/(\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==\r?\n)/, `$1\n${attribution}\n`);
}

function sourceAttribution(fileName: string): Plugin {
  return {
    name: "better-eh-source-attribution",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const script = bundle[fileName];
      if (script?.type === "chunk") {
        script.code = injectAttribution(script.code);
      } else if (script?.type === "asset" && typeof script.source === "string") {
        script.source = injectAttribution(script.source);
      }
    },
  };
}

/**
 * 配置用户脚本的构建方式和发布产物。
 */
export default defineConfig(({ mode }) => {
  const minify = mode === "userscript-min";
  const fileName = minify ? "better-eh.min.user.js" : "better-eh.user.js";

  return {
    plugins: [
      vue(),
      tailwindcss(),
      monkey({
        entry: "./src/userscript.ts",
        userscript: {
          name: {
            "": "Better EH",
            "zh-CN": "Better EH 画廊浏览器",
          },
          namespace: "better-eh",
          version: manifest.version,
          license: "MIT",
          homepageURL: "https://github.com/0EVfmx6J/better-eh",
          description: {
            "": "A gallery browser for E-Hentai, ExHentai and nHentai on desktop and iOS",
            "zh-CN": "适用于桌面 Tampermonkey 和 iOS Userscripts 的 E-Hentai、ExHentai 和 nHentai 画廊浏览器。",
          },
          match: [...ehMatchPatterns, ...nhMatchPatterns],
          "run-at": "document-end",
          noframes: true,
          grant: ["GM.getValue", "GM.setValue", "GM.xmlHttpRequest"],
          connect: [...originImageHosts, ...ehTagCountHosts],
        },
        build: {
          fileName,
          metaFileName: false,
        },
        styleImport: false,
      }),
      sourceAttribution(fileName),
    ],
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
    },
    build: {
      target: ["safari16", "chrome105", "firefox102"],
      minify,
      cssMinify: minify,
      // 第二次构建保留前一次生成的未压缩脚本。
      emptyOutDir: !minify,
      sourcemap: false,
    },
  };
});
