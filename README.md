# Better EH

给 E-Hentai、ExHentai 和 nHentai 用的浏览和阅读脚本。

## 功能

- 画廊列表可以切换网格和列表，往下滑会自动加载下一页。
- 搜索框支持中文标签联想，点详情页的标签也能加到搜索框。
- 可以批量加入稍后阅读，或批量删除浏览历史和稍后阅读里的记录。阅读进度按站点保存在当前浏览器里。
- 单页和双页阅读支持左右或上下翻页，可在「Better EH 设置」里选择翻页方式。左右翻页时，双页页序、缩略图和进度条会跟随「下一页位置」调整。「稍后阅读」点「全部阅读」可以按顺序连着看。
- 支持浅色和深色主题。

## 安装和使用

两个版本都内嵌运行依赖，任选一个文件即可安装。可读版保留项目代码的函数名和排版，第三方库已压缩。

- [压缩版 better-eh.min.user.js](https://github.com/0EVfmx6J/better-eh/releases/latest/download/better-eh.min.user.js)
- [可读版 better-eh.user.js](https://github.com/0EVfmx6J/better-eh/releases/latest/download/better-eh.user.js)

- 桌面用 Tampermonkey。装好扩展后，打开上面的链接并点安装。
- iPhone 或 iPad 用 Userscripts。在 Safari 启用扩展并允许它访问站点，再把下载的脚本放进 Userscripts 的脚本目录。

装好后刷新站点页面即可。手机上阅读时，轻点画面中间可以显示或收起菜单和进度条，拖动进度条可以跳页。

用「打开原站」可以切回原站页面。点原站右上角的拉环，就能回到 Better EH。

## 自托管同步服务

在 Better EH 的站点导航打开「同步设置」，可用单人自托管服务在多台设备间加密同步常用搜索、搜索历史、浏览历史、阅读进度和稍后阅读。[启动和配置说明](apps/sync-server/README.md)
