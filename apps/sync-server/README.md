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

## 许可证

同步服务与共享包采用 [Better EH 双授权](../../LICENSE)，可选 `AGPL-3.0-only` 或 `LicenseRef-MITNC-1.0`。选择 AGPLv3 并修改服务后，如果用户可以通过网络与修改版交互，请按[第 13 条](../../LICENSES/AGPL-3.0-only.txt)向这些用户显著提供免费获取该修改版对应源码的方式。
