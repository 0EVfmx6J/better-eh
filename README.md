# Better EH

给 E-Hentai、ExHentai 和 nHentai 用的浏览和阅读脚本。

## 功能

- 画廊列表可以切换网格和列表，往下滑会自动加载下一页。
- 搜索框支持中文标签联想，点详情页的标签也能加到搜索框。
- 可以批量加入稍后阅读，或批量删除浏览历史和稍后阅读里的记录。阅读进度按站点保存在当前浏览器里。
- 单页和双页阅读支持左右或上下翻页，可在「Better EH 设置」里选择翻页方式。左右翻页时，双页页序、缩略图和进度条会跟随「下一页位置」调整。「稍后阅读」点「全部阅读」可以按顺序连着看。
- 支持浅色和深色主题。

## 安装和使用

任选一个版本安装即可。

- [压缩版 better-eh.min.user.js](https://github.com/0EVfmx6J/better-eh/releases/latest/download/better-eh.min.user.js) 内嵌第三方库和四种界面语言的词表，适合单文件安装。
- [可读版 better-eh.user.js](https://github.com/0EVfmx6J/better-eh/releases/latest/download/better-eh.user.js) 保留代码排版。安装或升级时，脚本管理器通过 `@require` 从同一版 GitHub Release 下载运行库，无需手动安装第二个文件。

桌面用 Tampermonkey。装好扩展后，打开上面的链接并点安装。若运行库下载失败或版本不匹配，页面会保留原站界面。可以重新安装可读版，或改用压缩版。

iPhone 或 iPad 用 Userscripts，建议选压缩版。在 Safari 启用扩展并允许它访问站点，再把下载的脚本放进 Userscripts 的脚本目录。

装好后刷新站点页面即可。手机上阅读时，轻点画面中间可以显示或收起菜单和进度条，拖动进度条可以跳页。

用「打开原站」可以切回原站页面。点原站右上角的拉环，就能回到 Better EH。

## 自托管同步服务

在 Better EH 的站点导航打开「同步设置」，可用单人自托管服务在多台设备间加密同步常用搜索、搜索历史、浏览历史、阅读进度和稍后阅读。[启动和配置说明](apps/sync-server/README.md)

## 许可证

Better EH 的用户脚本、共享包、同步服务和项目文档采用双授权。你可以任选以下一种许可证，遵守所选协议的条款。

- [GNU AGPL v3，仅限第 3 版](LICENSES/AGPL-3.0-only.txt)（`AGPL-3.0-only`）向所有人开放。
- [MIT + NO CLAUDE 1.0](LICENSES/LicenseRef-MITNC-1.0.txt)（`LicenseRef-MITNC-1.0`）提供宽松授权，第 2 条列出的主体除外。该排除条款仅适用于 MITNC 授权。

脚本头的 `@license` 标注 `AGPL-3.0-only`，脚本头下方列出双授权标识。在「Better EH 设置 → 许可证与声明」中可离线查看两份协议全文和第三方署名。第三方依赖、图标及词库各自遵循原许可。详见[双授权声明](LICENSE)和[第三方词库说明](THIRD_PARTY_NOTICES.md)。

在 [GitHub Releases](https://github.com/0EVfmx6J/better-eh/releases) 中找到与脚本头 `@version` 对应的版本，下载 Source code 即可取得该版源码和构建脚本。使用 Node.js 24 和根目录 `package.json` 指定的 pnpm，在仓库根目录依次运行 `pnpm install --frozen-lockfile` 和 `pnpm run build`，产物位于 `apps/userscript/dist/`。

可读版的 `@require` 固定到发布标签和 `better-eh.runtime.<内容摘要>.js`，并附带完整 SHA-256。运行库包含第三方依赖、界面词表、完整许可正文，以及增强界面和原站拉环的样式。词表和许可在运行库中保留明文，在单文件压缩版中使用 gzip 压缩后以 Base64 内嵌。两种版本均可离线展开许可正文。

开发时使用 `pnpm dev`，或直接安装本地构建的压缩版。未发布的本地构建可能还没有对应的线上运行库。
