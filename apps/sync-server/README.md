# Better EH 同步服务

供个人自托管，在多台设备间同步常用搜索、搜索历史、浏览历史、阅读进度和稍后阅读，也可以共用图片和页面缓存。支持 E-Hentai、ExHentai 和 nHentai。

## 使用

### 1. 启动服务

在已安装 Docker 和 Docker Compose 的 Linux 主机上，从仓库根目录运行。

```sh
sudo install -d -m 0700 -o 1000 -g 1000 /data/better-eh /data/better-eh/cache
sudo test -f /data/better-eh/config.json || sudo install -m 0644 apps/sync-server/config.example.json /data/better-eh/config.json
docker compose -p better-eh -f apps/sync-server/compose.yaml up -d --build --wait
docker compose -p better-eh -f apps/sync-server/compose.yaml exec -T sync node dist/src/pair.js
```

最后一条命令输出配对码。数据、配对密钥和缓存保存在 `/data/better-eh`。如需调整缓存容量，修改 `config.json` 里的 `imageCacheMaxBytes` 后重启服务。

### 2. 配置 HTTPS

将域名指向这台主机，在宿主机的 Caddy 配置中加入以下站点，将 `sync.example.com` 换成自己的域名，然后重载 Caddy。

```caddyfile
sync.example.com {
    reverse_proxy 127.0.0.1:8787
}
```

访问 `https://sync.example.com/health`，确认返回 `{"status":"ok"}`。

### 3. 配对设备

1. 在 Better EH 的站点导航中打开「同步设置」。
2. 填写服务地址（如 `https://sync.example.com`）和配对码，打开「启用同步」，勾选所需功能后保存。
3. 在其他设备上填写相同的地址和配对码。

## 备份和迁移

在已配对设备的「同步设置 → 服务器备份」中导出 ZIP。备份包含全部站点的同步记录（含选词偏好和删除标记）、操作回执、页面、图片和缓存关联。配对码、服务配置和仅留在设备上的数据不会打包。传输使用现有配对加密，下载到本机的 ZIP 是明文，请妥善保存。

导入时请选择 Better EH 导出的原始 ZIP。默认「合并」补入缺失的数据，记录键、同名常用搜索和缓存冲突时保留服务器版本，选词偏好按最近选择和清空时间合并。历史容量限制仍然生效。「覆盖」会替换所有站点的数据，保留目标服务的配对和配置。建议先导出当前数据再确认覆盖。导入成功后刷新各设备上的页面。

- 导入和导出均分阶段显示进度。传输期间保持标签页打开，一次处理一个任务。导入开始校验后请等待完成。超过 30 分钟没有客户端请求时会清理临时任务。
- 大文件建议用能直接选择保存位置的桌面浏览器。其他浏览器受本机 Blob 大小和可用空间限制。备份使用 ZIP64 和 2 MiB 加密分块，反向代理需允许该大小及加密开销。
- 缓存目录需支持硬链接和同卷重命名。导出时请为 ZIP 和数据库快照预留空间，导入时还需要暂存 ZIP、还原文件和临时数据库。还原后缓存超出配置容量会中止导入。
- 选词偏好默认只在本机保存，需在各设备勾选「选词偏好」。备份、选词同步和清除服务器整本缓存需要升级同步服务。

## 许可证

同步服务与共享包采用 [Better EH 双授权](../../LICENSE)，可选 `AGPL-3.0-only` 或 `LicenseRef-MITNC-1.0`。选择 AGPLv3 并修改服务后，如果用户可以通过网络与修改版交互，请按[第 13 条](../../LICENSES/AGPL-3.0-only.txt)向这些用户显著提供免费获取该修改版对应源码的方式。
