# 夜局

这是运行包。解压后，用 Node.js 22.13 或更新版本启动。推荐使用 Node.js 24。

```sh
node server.mjs
```

本机打开 [牌桌](http://localhost:3000/)。手机与电脑在同一局域网时，可以用终端打印的局域网地址打开，也可以由房主点击「创建房间」和「邀请朋友」生成二维码。双方准备就会开局。一个人可以选择「单人练习」。

### 已有 HTTPS 反向代理的服务器

将整个目录复制到服务器。把示例域名替换为实际域名。

```sh
HOST=127.0.0.1 PORT=3000 PUBLIC_ORIGIN=https://game.example.com node server.mjs
```

将该域名下的网站请求和 `/live` 的 WebSocket 连接都代理到 `127.0.0.1:3000`，保留原始 Host 和 Upgrade 头。代理需要允许长连接，健康检查地址为 `/healthz`。只在受信代理会覆盖 `X-Real-IP` 且客户端无法直连应用端口时，额外设置 `TRUST_PROXY=1`。

运行单个进程。房间只在内存里，服务重启会结束所有对局。短暂掉线后请在原标签页中恢复，离线座位最多保留 90 秒。邀请链接不包含恢复座位的凭据。

服务端依赖声明见 `THIRD-PARTY.txt`，浏览器依赖声明见 `public/licenses.txt`，字体许可见 `public/fonts`。
