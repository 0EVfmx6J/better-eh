# Better EH 同步服务

使用 TypeScript、NestJS（Fastify 适配器）、Drizzle ORM 和 SQLite，要求 Node.js 24 或更新版本。每个实例供一个人使用。多台设备用同一个配对码。E-Hentai、ExHentai 和 nHentai 的记录按站点存储。

## 后端分层

`SyncModule` 注册 Controller、Service、Repository 和 SQLite 连接。NestJS 的 IoC 容器通过构造器注入这些依赖。HTTP 服务和配对命令使用同一个部署密钥。

- `controller/` 接收加密同步请求，使用 `dto/` 校验解密后的业务数据。
- `service/` 处理 HPKE 封装、配对授权、同步冲突、续读进度合并和幂等重试。
- `repository/` 用 Drizzle 读写数据并管理同步事务。
- `model/` 定义 Drizzle 实体映射、主键和索引。
- `config/` 打开 SQLite 数据库，并按 `schema.sql` 创建表和索引。

## Docker 部署

容器将宿主机的 `/data/better-eh` 挂载到容器内的 `/data`。SQLite 和配对密钥保存在这个目录。宿主机默认通过 `127.0.0.1:8787` 访问同步服务。

在 Linux 宿主机的仓库根目录运行以下命令。容器内的服务用户 UID 和 GID 均为 `1000`。

```sh
sudo install -d -m 0700 -o 1000 -g 1000 /data/better-eh
sudo install -d -m 0700 -o 1000 -g 1000 /data/better-eh/cache
sudo cp -n apps/sync-server/config.example.json /data/better-eh/config.json
sudo chmod 0644 /data/better-eh/config.json
docker compose -p better-eh -f apps/sync-server/compose.yaml up -d --build --wait
docker compose -p better-eh -f apps/sync-server/compose.yaml exec -T sync node dist/src/pair.js
```

从旧版 `better-eh_sync-data` 命名卷迁移时，先停止同步容器，再把旧卷的全部内容复制到空的 `/data/better-eh`，保留文件属主和权限。用 `docker volume inspect --format '{{.Mountpoint}}' better-eh_sync-data` 查询旧卷的宿主机路径。复制完成后再启动服务，现有客户端可继续使用原配对码。

将域名指向宿主机，在宿主机 Caddy 的站点配置中加入以下内容并重载。Caddy 为域名申请并自动续期证书。

```caddyfile
sync.example.com {
    reverse_proxy 127.0.0.1:8787
}
```

通过 `GET /health` 检查 HTTPS 入口。测试环境和正式环境分别生成配对材料。

## 图片和页面缓存

宿主机上的 `/data/better-eh/config.json` 以只读方式挂载到容器。修改 `imageCacheMaxBytes` 后重启生效，默认 50 GB（50,000,000,000 字节）。图片和页面共用 `/data/better-eh/cache`，写入超额时从最早写入的文件开始淘汰。读取和替换保留原有淘汰顺序。

```text
cache/<site>/
├── cover/<图片键>.<格式>
└── gallery/<gallery-id>/
    ├── gallery.json
    ├── gallery-hc1.json
    ├── thumbnails/<批次>/
    │   ├── page.json
    │   └── <图片键>.<格式>
    └── reader/<页码>/
        ├── page.json
        └── <图片键>.<格式>
```

封面按实际图片 URL 生成键。缩略图批次从 1 开始，E-Hentai 的 `?p=1` 对应第 2 批，同一批内多格共用的拼图存一份。正文图片按画廊和页码查找，用下载后的图片资源键命名，关闭页面缓存时也能独立命中。

升级时同时更新服务端和用户脚本，新目录会从空缓存重新回填。旧的 `/data/better-eh/image-cache` 可在升级后删除。

脚本启用同步后，正文图、封面图和缩略图共用图片缓存及容量。缓存未命中时，脚本从原站获取图片，单张最多缓存 32 MiB。缩略图拼图按整张图片存储，各格保留原有的裁切位置。图片缓存不可用时，界面会直接显示原站图片。缓存读写通过 `POST /v1/image-cache` 使用同一配对码鉴权，元数据与图片字节均经 HPKE 加密传输。

点击「重试图片」或「加载原图」后，成功显示的图片会写回同一阅读页的缓存，已有条目会被替换。之后再次打开该页时，脚本优先读取恢复后的图片。替换图片保留该条目的淘汰顺序。

## 页面缓存

画廊详情和阅读页的解析结果通过加密的 `POST /v1/page-cache` 在配对设备间共用。每份快照最多 1 MiB，以 JSON 保存。

增强界面内导航时，依次查内存与同步缓存。缓存未命中或服务不可用时向原站读取，手动刷新和重试图片也会读取原站。直接打开或刷新浏览器标签页时，浏览器会先向原站请求首屏 HTML，再由脚本解析并写入缓存。

## 本地开发

在仓库根目录安装依赖并启动服务。

```sh
pnpm install --frozen-lockfile
pnpm --filter @better-eh/sync-server start
```

首次启动生成 X25519 密钥对和随机访问密钥，保存到数据库旁的 `<数据库文件>.pairing.json`。运行配对命令后，将输出的一行配对码粘贴到自己的设备。

```sh
pnpm --filter @better-eh/sync-server pair
```

| 环境变量              | 默认值                              |
| --------------------- | ----------------------------------- |
| `BETTER_EH_SYNC_HOST` | `127.0.0.1`                         |
| `BETTER_EH_SYNC_PORT` | `8787`                              |
| `BETTER_EH_SYNC_DB`   | `apps/sync-server/data/sync.sqlite` |

配对命令使用与服务相同的 `BETTER_EH_SYNC_DB`。脚本接受 HTTPS 地址，本机测试可用回环 HTTP 地址。

早期开发版使用带账号的 SQLite 表。首次运行当前版本时使用空库。

## 在脚本中启用同步

1. 在电脑的站点侧栏或手机的站点导航打开「同步设置」。
2. 填写服务地址和配对码，打开「启用同步」，选择这台设备要开启的能力，再点击「保存设置」。
3. 其他设备填写相同的服务地址和配对码，即可访问当前站点的同一份记录。

同步设置有一个总开关和六个单项开关。关闭总开关会暂停远程读写，并保留配对信息和单项选择。关闭单项时，搜索历史、浏览历史、阅读进度和稍后阅读使用本机存储，图片和页面仍可使用浏览器缓存及原站。选择「断开同步」会移除保存的服务地址和配对码。

服务端保留最近 8 个不同的搜索词、最近 500 条浏览历史和最近 500 条独立续读进度。浏览历史和阅读进度都打开时，主动移除一条浏览历史也会清除该画廊的进度。

## 加密传输

1. 配对码含源站公钥和随机访问密钥，源站持有 X25519 私钥。
2. 脚本用配对时固定的公钥为每次 `POST /v1/sync` 建立 HPKE Base 上下文，算法为 X25519、HKDF-SHA256 和 AES-128-GCM。访问密钥和业务数据一起写入密文。
3. 源站验证访问密钥后处理请求，并从本次 HPKE 上下文派生响应密钥。封装遵循 RFC 9458 §4.6 的扩展方式，使用 Better EH 的 JSON 格式。外层请求和响应均为二进制。

源站解密后合并数据并写入 SQLite。长期源站私钥泄露后，使用它的公钥封装的历史流量可能被解密。

## 同步数据格式

解密后的 `site` 接受 `e-hentai.org`、`exhentai.org`、`nhentai.net`。请求最多提交 100 条变更。每条变更携带一个 UUID 格式的 `id` 和发起操作时设备已应用的 `baseRevision`。操作 ID 按站点去重。重试原操作时复用该 ID 和原始变更。

| `type`            | 额外字段                                   |
| ----------------- | ------------------------------------------ |
| `put-search`      | `term`、`searchedAt`                       |
| `clear-search`    | 无                                         |
| `put-history`     | `entry: { gallery, visitedAt, progress? }` |
| `delete-history`  | `href`、`keepProgress?`                    |
| `put-progress`    | `href`、`entry: { progress, progressAt }`  |
| `delete-progress` | `href`                                     |
| `put-later`       | `entry: { gallery, savedAt }`              |
| `delete-later`    | `href`                                     |

`gallery` 包含 `href`、`title`、`pages` 和可选的 `cover`。时间戳以毫秒表示。`progress` 包含续读地址 `href` 和从 1 开始的页码 `index`。仅浏览详情页时可省略 `progress`，服务会保留该条历史已有的进度。

请求可带 `scope`，以 `searchHistory`、`readingHistory`、`readingProgress` 和 `readLater` 四个布尔字段选择返回的记录。游标仍按站点推进，包括本次未返回的集合。

```json
{
  "site": "e-hentai.org",
  "cursor": 0,
  "changes": [
    {
      "id": "c68a7039-cb6f-42ea-9589-0d826b697a62",
      "baseRevision": 0,
      "type": "put-search",
      "term": "tag:example",
      "searchedAt": 1796083200000
    }
  ]
}
```

响应返回 `outcomes` 和 `records`。按 `revision` 从小到大应用 `records`，应用成功后保存返回的 `cursor`。首次拉取使用 `cursor: 0`。当 `hasMore` 为 `true`，用新游标和空的 `changes` 继续拉取。

- 每条记录以 `collection` 和 `key` 标识。`entry: null` 表示删除。搜索集合中空键的删除记录表示清空整个集合。
- `outcomes` 为每个上传的 ID 返回 `applied` 或 `conflict`。搜索与访问按操作时间合并。遇到设备尚未看到的删除时，服务可以拒绝旧写入，设备可以拉取后重新操作。
- 导入已有本地数据时，`put-*` 可以带上 `initial: true`，仅补充云端从未出现的记录。云端清空过的搜索历史从新的搜索开始重建。
- 清空搜索按服务端受理顺序执行。清空前已写入的关键词一并移除。
- 外层 HTTP `401` 表示密文或访问密钥无效。通过验证的请求使用加密响应，内层 `status` 为 `200` 时包含同步结果，`400` 表示请求格式不符，`409` 表示游标超过服务器当前版本。
