# Better EH

Better EH 是一款适用于 E-Hentai、ExHentai 和 nHentai 的浏览器脚本。你可以用中文搜标签，把感兴趣的画廊加入「稍后阅读」，下次打开时从上次读到的那一页继续。

## 安装

### 电脑

1. 在浏览器里安装 [Tampermonkey](https://www.tampermonkey.net/index.php?locale=zh)。如果用 Chrome，右键点击 Tampermonkey 图标，进入「管理扩展程序」，开启「允许用户脚本」。
2. 点击[安装 Better EH](https://github.com/0EVfmx6J/better-eh/releases/latest/download/better-eh.min.user.js)，在弹出的页面中确认安装。
3. 刷新画廊网站，看到左上角的 **Better EH** 就可以开始了。

如果想查看脚本代码，也可以选择[可读版](https://github.com/0EVfmx6J/better-eh/releases/latest/download/better-eh.user.js)。两个版本只需安装一个。

### iPhone 和 iPad

1. 安装 [Userscripts](https://apps.apple.com/app/userscripts/id1463298887)，打开 App，确认脚本文件夹的位置。
2. 在 Safari 中启用 Userscripts 扩展，允许它访问你要使用的站点。
3. [下载 Better EH 单文件版](https://github.com/0EVfmx6J/better-eh/releases/latest/download/better-eh.min.user.js)，用「文件」App 把下载的文件移到刚才的脚本文件夹。
4. 回到 Safari，刷新画廊网站。如果界面没有变化，打开 Userscripts 扩展菜单，检查 Better EH 是否已启用。

## 使用演示

### 在网格和列表之间切换

想看大封面时选网格，想快速浏览标题时选列表。点击搜索结果右上角的布局图标就能切换。往下滑会自动加载下一页。

![在 ExHentai 搜索结果中，从网格切换到列表，再切回网格](docs/images/ex-list.gif)

### 从详情页找同类画廊

点击标签，选「立即搜索此标签」就能查看同类作品。想保留原来的搜索条件，可以像下图一样选「包含」，把标签加到搜索框。选「排除」则会跳过带这个标签的画廊。

![在 ExHentai 详情页点击「画集」标签，选择「包含」加入搜索框](docs/images/ex-detail.gif)

### 在阅读器里跳页

在详情页点「进入阅读」，或直接点想看的那一页的缩略图。阅读时，电脑上点右上角的菜单按钮，手机上轻点画面中间。展开底部的缩略图导航，点一下就能跳到对应页。

![在 ExHentai 阅读器中展开缩略图导航，从第 1 页跳到第 4 页](docs/images/ex-reader.gif)

## 使用技巧

- **想连着看几本？** 点「多选」，勾选画廊后点「稍后阅读」。在「稍后阅读」里点「全部阅读」，就能按顺序连着看。
- **习惯从右往左翻？** 在「Better EH 设置」里把翻页方式设为「左右翻页」，下一页位置选「左侧」。阅读菜单里可以切换连续和单页模式，宽屏还支持双页。
- **想提前加载图片？** 在列表或详情页点「整本缓存」，也可以在详情页点「选页缓存」，只保存想看的几页。
- **想换个主题？** 点右上角的月亮或太阳图标，在深色和浅色之间切换。
- **想切回原站？** 点右上角的「打开原站」。想回来时，点原站右上角的拉环。

## 跨设备续读

默认情况下，阅读进度按站点保存在当前浏览器。需要在电脑和手机之间同步阅读进度、稍后阅读和搜索记录时，可以[搭建自己的同步服务](apps/sync-server/README.md)，再在两台设备的「同步设置」里填入相同的服务地址和配对码。

## 许可证

Better EH 的用户脚本、共享包、同步服务和项目文档采用双授权。你可以任选以下一种许可证，遵守所选协议的条款。

- [GNU AGPL v3，仅限第 3 版](LICENSES/AGPL-3.0-only.txt)（`AGPL-3.0-only`）向所有人开放。
- [MIT + NO CLAUDE 1.0](LICENSES/LicenseRef-MITNC-1.0.txt)（`LicenseRef-MITNC-1.0`）提供宽松授权，第 2 条列出的主体除外。该排除条款仅适用于 MITNC 授权。

脚本头的 `@license` 标注 `AGPL-3.0-only`，脚本头下方列出双授权标识。在「Better EH 设置 → 许可证与声明」中可离线查看两份协议全文和第三方署名。第三方依赖、图标及词库各自遵循原许可。详见[双授权声明](LICENSE)和[第三方词库说明](THIRD_PARTY_NOTICES.md)。
