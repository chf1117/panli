# 盘历

盘历是一本把宏观数据、加密事件和美股财报排在同一本月历上的市场日历。它只记录已经能核对到来源的数字和原文，不编写评论，也不把价格涨跌写成某件事造成的。

本仓库是公开的网页应用（Next.js）。日历数据存在本地 SQLite 里，由定时脚本从公开、免费的来源采集。

## 功能

- 首页就是月历。格子上的圆点一颗代表一件事，颜色分三档：红（重大）、橙（重要）、黄（关注）。
- 右侧当天栏和事件详情里，可以看到预期、公布值和价格观察。
- 预期分成两类，不混在一条记录里：数据共识（例如 CPI 年率），以及利率路径的隐含概率（美联储、日本央行）。
- 时间一律北京时间在前，美东时间放在括号里。
- 价格窗口：
  - 宏观等事件：纳指看事件后 1 小时和当日美股收盘；比特币只看事件后 1 小时。
  - 没有确切钟点的突发事件：看 UTC 当天的比特币日线开盘到收盘。
  - 盘后财报：看次日现金盘开盘到收盘；若次日休市，顺延到随后一个交易日，并写明。盘前财报仍用原来的窗口。
  - 休市写「休市」，不写 0。没有 +24 小时窗口。
- 公布后的评论只摘来源里的英文原句，不译成中文。方向标签来自原句里的字眼，或已经记下的价格观察。
- 支持浅色 / 深色外观。

首次启动会按内置目录生成空库。共识、公布值、价格观察等数字，要等更新任务跑过之后才会出现。

## 数据来源

全部使用免费、可公开访问的来源，不购买付费接口密钥。

| 数据 | 来源 |
| --- | --- |
| CPI、非农、PCE 的共识和公布值 | TradingView 经济日历公开接口 |
| CPI、非农的发布日核对 | 美国劳工统计局（BLS）官网日程页 |
| 美联储利率路径（会前隐含概率） | Kalshi 预测市场合约价 |
| 美联储已公布的利率决定 | 美联储官网议息声明 |
| 日本央行利率路径 | Polymarket 预测市场合约价 |
| 日本央行已公布的决定 | 日本央行官网货币政策声明 |
| 财报日期、个股和纳指日线 | Yahoo Finance 公开接口 |
| 比特币 1 小时或当日涨跌 | 币安 BTCUSDT K 线（取不到时用 Coinbase） |
| 比特币季度期权最大痛点 | [XOOMAR](https://xoomar.com) 提供的 Deribit 季度期权快照（第三方，不是 Deribit 官方，也不是 Coinglass） |
| 大型交易所被盗事件的发现与确认 | DefiLlama 被盗事件汇总，以及 Google 新闻里已知媒体的报道；名单内事件另对照官方公告 |
| 公布后市场评论 | 已配置的 CNBC 报道，只保存英文原句 |

## 定时更新

时区固定为 `Asia/Shanghai`（北京时间）。

- 本机开发：在项目目录另开一个终端执行 `npm run jobs`。
- Docker：不用另外启动，定时任务已经在网站进程里（见下面「在群晖 NAS 上用 Docker 部署」）。

- 每天 06:00：核对已公布的宏观数据，尝试写入预期，并记录能解析到的美股收盘与价格观察。盘后财报的「次日现金盘」数字，通常也在次日现金盘收盘之后的这次任务里写入。
- 每天 10:00：补盘后财报日期，并记录能解析到的个股观察。10 点时次日美股往往还没开盘，所以次日现金盘数字若 06:00 没写上，会在当天 10:00 再试一次。

## 手动更新

不要在开发服务器运行时，另开进程去写同一个 SQLite 文件。站点已经在跑时，请用下面的接口，或打开「更新」页上的按钮：

```bash
curl -X POST http://127.0.0.1:4317/api/update \
  -H "content-type: application/json" \
  -d '{"job":"macro"}'
```

`job` 可以是 `macro`、`earnings` 或 `all`。若设置了环境变量 `UPDATE_TOKEN`，还要加上请求头 `x-update-token`。

也可以在停掉站点进程之后，用脚本跑一次：

```bash
npm run update -- macro
npm run update -- earnings
npm run update -- all
```

## 安装和运行

需要 Node.js（建议 20 或以上）。在项目目录：

```bash
npm install
npm run dev
```

开发服务监听 `0.0.0.0:4317`。浏览器打开 `http://127.0.0.1:4317` 即可。

生产环境：

```bash
npm run build
npm run start
```

`npm run start` 同样监听 `0.0.0.0:4317`。因为 `next.config.ts` 里为 Docker 打开了 `output: "standalone"`，`next start` 会打印一行警告，但可以正常运行。Docker 镜像里用的是 `node server.js`。

可选环境变量：

| 变量 | 说明 |
| --- | --- |
| `DATA_DIR` | 数据库目录，默认是项目下的 `data/`。库文件名为 `panli.sqlite`。 |
| `UPDATE_TOKEN` | 手动更新接口的口令。设置后，请求须带请求头 `x-update-token`；未设置则不校验。不要把真实口令写进代码或提交到仓库。 |

## 在群晖 NAS 上用 Docker 部署

适用于群晖 DSM 7 的 Container Manager（Intel / AMD 的 x86_64 机型，例如 DS220+）。仓库里已经带了 `Dockerfile`、`docker-compose.yml`、`.dockerignore` 和 `.env.example`。

### 设计说明

- 只有一个容器、一个服务。网站和定时任务跑在同一个进程里，只有这个进程打开 SQLite 文件。
- 不要再另起一个进程（例如另一个跑 `npm run jobs` 的容器）去写同一个数据库。网站进程长期持有数据库文件，另一个进程同时写入，网站可能读到损坏的页，报 `database disk image is malformed`。
- 定时任务由环境变量 `PANLI_SCHEDULER=1` 打开（`docker-compose.yml` 已设置），时间和本机一致：北京时间每天 06:00 和 10:00。
- 数据库放在挂载目录 `./data`，重建镜像、升级都不会丢。容器以 root 运行（`docker-compose.yml` 里的 `user: "0:0"`），避免群晖共享目录的权限导致写不进数据库。
- 镜像里装了 `poppler-utils`，日本央行声明的 PDF 需要它来解析。

### 第一次启动会发生什么

`data/` 是空的也可以。第一次访问网站时，会自动建表并写入内置的事件清单，这时页面里只有日历骨架，没有预期值、公布值和价格观察。要填上数据，可以：

1. 等下一次定时任务（北京时间 06:00 或 10:00）；或者
2. 马上手动触发一次，见下面「手动触发更新」。

如果想沿用本机已有的数据，在**第一次启动之前**，把本机 `data/panli.sqlite` 复制到 NAS 的 `data/` 目录里。只复制 `panli.sqlite` 这一个文件，不要带 `-wal`、`-shm` 文件。建议复制前先停掉本机站点，或者复制一份备份文件，改名为 `panli.sqlite`。如果容器已经启动过，先 `docker compose down`，再替换文件，删掉目录里旧的 `panli.sqlite-wal` 和 `panli.sqlite-shm`，然后重新 `up -d`。

### 方式一：Container Manager 项目

1. 在 DSM 的 File Station 里建一个目录，例如 `/volume1/docker/panli`。
2. 把本仓库的内容放进去。最简单的做法是在电脑上下载仓库的 ZIP（GitHub 页面 Code → Download ZIP），解压后上传到这个目录。注意要有 `Dockerfile`、`docker-compose.yml`、`package.json`、`app/` 等全部文件。
3. 在这个目录里新建 `data` 文件夹（空的即可）。需要沿用旧数据的话，把 `panli.sqlite` 放进去。
4. 需要口令的话，把 `.env.example` 复制成 `.env`，填上 `UPDATE_TOKEN=你的口令`。不需要就不用建 `.env`。
5. 打开 Container Manager → 项目 → 新增。项目名称填 `panli`，路径选 `/volume1/docker/panli`，来源选「使用现有的 docker-compose.yml」，按提示完成。第一次会在 NAS 上构建镜像，Celeron J4025 上大约需要几分钟。
6. 构建完成后，浏览器打开 `http://NAS-IP:4317`（把 `NAS-IP` 换成 NAS 的局域网地址）。

### 方式二：SSH 命令行

先在 DSM 控制面板里开启 SSH，登录 NAS 后：

```bash
cd /volume1/docker
sudo git clone https://github.com/chf1117/panli.git
cd panli
cp .env.example .env     # 可选，需要口令时再编辑 UPDATE_TOKEN
sudo docker compose up -d --build
```

如果 NAS 上的 Docker 比较老，没有 `docker compose` 子命令，把它换成 `docker-compose`。`git clone` 会带上空的 `data/` 目录，需要沿用旧数据的话把 `panli.sqlite` 放进去。

### 日常操作

在项目目录里执行（SSH 方式）；Container Manager 里对应「项目」页的操作按钮和日志页。

```bash
sudo docker compose logs -f --tail=100     # 看日志，能看到定时任务的排程和每次更新的记录
sudo docker compose ps                     # 看状态，healthy 表示健康检查通过
sudo docker compose restart                # 重启
sudo docker compose down                   # 停止并删除容器（data/ 里的数据保留）
```

#### 手动触发更新

网站运行时，请用接口或「更新」页上的按钮，不要另开进程去写数据库：

```bash
curl -X POST http://NAS-IP:4317/api/update \
  -H "content-type: application/json" \
  -d '{"job":"all"}'
```

`job` 可以是 `macro`、`earnings` 或 `all`。如果在 `.env` 里设置了 `UPDATE_TOKEN`，再加一行 `-H "x-update-token: 你的口令"`。第一次可能要 20 秒左右。

#### 升级

```bash
cd /volume1/docker/panli
sudo git pull
sudo docker compose up -d --build
```

数据在 `data/` 里，不受影响。用 ZIP 方式部署的，把新的文件覆盖到目录里（不要覆盖 `data/` 和 `.env`），然后在 Container Manager 里对项目执行「构建」或「重新构建」。

#### 备份

数据库是 `data/panli.sqlite`。备份前先停止容器，再复制整个 `data/` 目录：

```bash
sudo docker compose stop
sudo cp -a data data-backup-$(date +%Y%m%d)
sudo docker compose start
```

不要在容器运行时只复制 `panli.sqlite`，数据可能还有一部分在旁边的 `panli.sqlite-wal` 文件里。

### 注意

- 镜像需要联网下载依赖和第一次构建；运行时需要能访问第三方数据源（见上面的数据来源表）。国内网络环境下，部分来源可能取不到，对应的数据就会保持空白，日志里会有记录。
- 端口 4317 如果被占用，把 `docker-compose.yml` 里 `ports` 的左边改掉，例如 `"8317:4317"`，然后访问 `http://NAS-IP:8317`。
- 容器里的时区是 `Asia/Shanghai`，不要改，定时任务的时间都按北京时间写。

## 目录结构

```
app/           页面和接口（月历、说明、更新、事件详情、/api/update）
components/    月历、事件详情、页头等界面
lib/           事件目录、数据库、时间与价格窗口规则
lib/jobs/      各类采集脚本
jobs/          定时进程（npm run jobs，本机开发用）和手动入口（npm run update）
data/          本地 SQLite（运行时生成，不入库）
instrumentation.ts  Docker 里在网站进程内启动定时任务（需 PANLI_SCHEDULER=1）
Dockerfile, docker-compose.yml, .dockerignore, .env.example  Docker 部署文件
```

## 已知限制和仍需人工的部分

- 美联储、日本央行的会议日期，比特币季度期权到期日，PCE 发布日，以及美股休市日，写在内置目录里，需要按年补充。
- 劳工统计局日程页有时会返回 403，那一轮就不改库里的发布日。
- 部分网络访问不了币安官网公告页，被盗事件的自动确认主要依靠已知媒体报道。
- 行情站标注为「估算」的财报日期不会写入，保持未定。
- 日本央行声明通常不给公布钟点，这些事件的价格观察会保持尚未记录。
- 公布后评论只覆盖已手工配置、且能核对到原句的文章；新事件默认是「评论尚未记录」，不会自动生成文字。
- 爆仓记录、每股收益共识没有免费可核对的来源，不采集。
- 不使用 Coinglass 等付费接口。

## 免责声明

盘历里的数字和评论是公开来源的摘录与观察，不是投资建议，也不构成对任何资产的推荐或预测。价格窗口里的涨跌，是该时间范围内看到的变化，不表示由某件事导致。
