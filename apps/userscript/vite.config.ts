import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import monkey, { type MonkeyUserScript } from "vite-plugin-monkey";
import vueRouter from "vue-router/vite";
import { ehMatchPatterns, ehTagCountHosts } from "@better-eh/site-eh/metadata";
import { nhMatchPatterns } from "@better-eh/site-nh/metadata";
import { userscriptBundles } from "./build/userscript-bundles.ts";
import manifest from "./package.json" with { type: "json" };
import { originImageHosts } from "./src/load-origin-image.ts";

const attribution = `Better EH · Third-party notices

EH 标签翻译来自 EhTagTranslation Database 贡献者，版本为 v7.30120.1。
https://github.com/EhTagTranslation/Database — CC BY-NC-SA 3.0 CN
https://creativecommons.org/licenses/by-nc-sa/3.0/cn/
EH 标签频次由 mokurin000/e-hentai-tag-count 提供，使用时直接读取 GitHub Releases。
https://github.com/mokurin000/e-hentai-tag-count
nHentai 标签翻译来自 lgou2w / L2 Studio，使用 @l2studio/nhentai-tags 0.3.5。
https://github.com/l2studio/nhentai-tags — 软件包采用 Apache-2.0，翻译数据采用 CC BY-SA 3.0。
https://creativecommons.org/licenses/by-sa/3.0/ — 中文标签按需加载。

@hpke/common includes code based on noble-curves (https://github.com/paulmillr/noble-curves).
Original files:
https://github.com/paulmillr/noble-curves/blob/b9d49d2b41d550571a0c5be443ecb62109fa3373/src/utils.ts
https://github.com/paulmillr/noble-curves/blob/b9d49d2b41d550571a0c5be443ecb62109fa3373/src/abstract/modular.ts
https://github.com/paulmillr/noble-curves/blob/b9d49d2b41d550571a0c5be443ecb62109fa3373/src/abstract/curve.ts
https://github.com/paulmillr/noble-curves/blob/b9d49d2b41d550571a0c5be443ecb62109fa3373/src/abstract/montgomery.ts
https://github.com/paulmillr/noble-curves/blob/b9d49d2b41d550571a0c5be443ecb62109fa3373/src/ed25519.ts
X25519/X448 timing hardening:
https://github.com/paulmillr/noble-curves/commit/c9a8031720412fad1006b4683dbffdf33d2cedf5`;

const metadata = {
  name: {
    "": "Better EH",
    "zh-CN": "Better EH 画廊浏览器",
    "zh-TW": "Better EH 畫廊瀏覽器",
    ja: "Better EH ギャラリービューアー",
    ko: "Better EH 갤러리 뷰어",
    ru: "Better EH — просмотр галерей",
  },
  namespace: "better-eh",
  version: manifest.version,
  // 分发平台使用标准 SPDX 标识，双授权声明紧跟脚本头，完整条款在设置中查看。
  license: "AGPL-3.0-only",
  homepageURL: "https://github.com/0EVfmx6J/better-eh",
  description: {
    "": "A gallery browser for E-Hentai, ExHentai and nHentai on desktop and iOS",
    "zh-CN": "适用于桌面 Tampermonkey 和 iOS Userscripts 的 E-Hentai、ExHentai 和 nHentai 画廊浏览器。",
    "zh-TW": "適用於桌面版 Tampermonkey 和 iOS Userscripts 的 E-Hentai、ExHentai 和 nHentai 畫廊瀏覽器。",
    ja: "デスクトップと iOS で E-Hentai、ExHentai、nHentai のギャラリーを検索・閲覧できます。",
    ko: "데스크톱과 iOS에서 E-Hentai, ExHentai, nHentai 갤러리를 검색하고 읽을 수 있습니다.",
    ru: "Поиск и просмотр галерей E-Hentai, ExHentai и nHentai в Tampermonkey на компьютере и в Userscripts на iOS.",
  },
  match: [...ehMatchPatterns, ...nhMatchPatterns],
  "run-at": "document-end",
  noframes: true,
  grant: ["GM.getValue", "GM.setValue", "GM.xmlHttpRequest"],
  connect: [...originImageHosts, ...ehTagCountHosts],
} satisfies MonkeyUserScript;

const targets = ["safari16", "chrome105", "firefox102"];

/**
 * 运行库自带词表、两份内联样式、许可和解压方法，不能反向引用主脚本。
 */
const runtimeModules =
  /(?:\/node_modules\/|^\0rolldown\/|vite-browser-external|\/packages\/ui\/src\/locales\/|\/packages\/core\/src\/messages\.ts$|\/apps\/userscript\/src\/(?:runtime-resources|unpack-text)\.ts$|\.css\?inline$)/;

/**
 * 配置开发预览、引用运行库的可读版以及独立安装的压缩版。
 */
export default defineConfig(({ command, mode }) => {
  const minified = mode === "userscript-min";
  const fileName = minified ? "better-eh.min.user.js" : "better-eh.user.js";
  const entry = "./src/userscript.ts";

  return {
    plugins: [
      vueRouter({
        routesFolder: fileURLToPath(new URL("../../packages/ui/src/pages", import.meta.url)),
        importMode: "sync",
        caseSensitive: true,
        dts: false,
      }),
      vue(),
      tailwindcss(),
      command === "serve"
        ? monkey({ entry, userscript: metadata, styleImport: false })
        : userscriptBundles(metadata, attribution, targets),
    ],
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
      __VUE_OPTIONS_API__: false,
      __INTLIFY_DROP_MESSAGE_COMPILER__: false,
      __VUE_I18N_FULL_INSTALL__: false,
      __VUE_I18N_LEGACY_API__: false,
      __INTLIFY_PROD_DEVTOOLS__: false,
    },
    build: {
      target: targets,
      minify: false,
      cssMinify: true,
      lib: { entry, formats: ["es"], fileName: () => fileName },
      rolldownOptions: {
        experimental: { attachDebugInfo: "none" },
        output: {
          comments: { legal: true, annotation: true, jsdoc: false },
          minifyInternalExports: false,
          codeSplitting: { groups: [{ name: "runtime", test: runtimeModules }] },
        },
      },
      emptyOutDir: !minified,
      sourcemap: false,
    },
  };
});
