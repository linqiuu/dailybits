# DailyBits Docker Compose 部署

DailyBits 可以放在一个 Docker Compose 栈里运行：`db` 提供 PostgreSQL，`migrate` 负责一次性执行 Prisma migration，`app` 提供网页和 API，`scheduler` 负责定时推送。

## 服务依赖

| 服务 | 作用 | 备注 |
| --- | --- | --- |
| `db` | PostgreSQL 16 | 数据卷为 `postgres_data` |
| `migrate` | 执行 `prisma migrate deploy` | `app` 和 `scheduler` 会等待它完成 |
| `app` | Next.js Web/API | 默认仅监听 `127.0.0.1:3000`，`/api/health` 检查 DB |
| `scheduler` | 持久化任务与三类推送消费者 | 默认按 `Asia/Shanghai` 和中国工作日规则运行 |

## 内部部署（使用已发布镜像）

推荐 Linux amd64、Docker Compose v2。同一目录放同版本的 `docker-compose.yml`、`.env.example`；数据保存在项目的 `postgres_data` 卷。升级时沿用原目录和 Compose 项目名，否则可能连到空库。**已有数据先看下方升级步骤，不要覆盖 .env。**

### 1. 取得镜像与配置

发布方在本地构建并验证，向 GHCR 发布 `sha-<完整 Git 提交号>` 和 `latest`；部署方不用装 Node 或拉源码。内网无法访问 GHCR 时，由制品管理员转存应用镜像及 `postgres:16-bookworm`，把下方两项替换为内网地址。拉取权限仅需读包，密码交互输入，不要放进项目 .env。

```bash
docker login ghcr.io -u YOUR_GITHUB_USER
# 仅首次安装
umask 077
cp -n .env.example .env
chmod 600 .env
```

**编辑** .env 里已有的同名项（不要重复追加），替换所有示例域名、占位符和开发值：

```dotenv
DAILYBITS_IMAGE=ghcr.io/linqiuu/dailybits:sha-<完整提交号>
POSTGRES_IMAGE=postgres:16-bookworm
POSTGRES_PASSWORD='<随机强密码>'
AUTH_MODE=gateway
ADMIN_USER_IDS=<Auth Hub 用户主键，多个用英文逗号分隔>
APP_PUBLIC_URL=https://dailybits.company.internal
APP_BIND_IP=127.0.0.1
APP_PORT=3000
INNER_API_BASE_URL=https://inner.company.internal
DIRECTORY_API_BASE_URL=https://inner.company.internal
MESSAGING_API_BASE_URL=https://inner.company.internal
DIRECTORY_INNER_API_KEY='<部门查询密钥>'
MESSAGING_INNER_API_KEY='<卡片发送密钥>'
PUSH_PROVIDER=card-service
PUSH_MOCK=false
CARD_SERVICE_API_BASE=https://cards.company.internal
CARD_SERVICE_SEND_API_KEY='<发送及补拉凭证>'
CARD_SERVICE_QA_ANSWER_CALLBACK_URL=https://dailybits.company.internal/api/card-events/qa-answer
CARD_SERVICE_EVENT_SECRET='<专用回调共享密钥>'
CONTENT_REPOSITORY=linqiuu/dailybits-content
CONTENT_SYNC_MINUTES=15
SCHEDULER_TIMEZONE=Asia/Shanghai
SKIP_NON_WORKING_DAYS=true
SCHEDULER_PUSH_INTERVAL_MS=1000
```

- 网关只允许可信反代访问 Web 端口。反代清除外部传入的身份头，按 Auth Hub 契约重新注入用户和部门信息。用户访问的域名填入 `APP_PUBLIC_URL`。部门搜索走 Directory，保存稳定 code。不要把本机 Mock 地址带到容器。
- QA 走 card-service，需支持幂等发送、管理链接、回调和 `GET /api/v1/qa/answers` 补拉。知识卡和资讯走 Inner API Messaging。凭证使用服务端密钥管理；如共用授权可配置 `INNER_API_KEY`，专用密钥优先。内网 HTTPS 信任链、代理见后文。
- Scheduler 需要 HTTPS 访问 `api.github.com` 及 `raw.githubusercontent.com`，不能直连时配 `OUTBOUND_PROXY_URL` 与 `NO_PROXY`。资讯生产任务独立，需在内容仓按北京时间提交当天文件。LLM 仅用于站内 AI 辅助生成，可不配置。生产模式不能用 `PUSH_MOCK` 拦截真实发送。

### 2. 启动、核验

```bash
docker compose config -q
docker compose pull db migrate app scheduler
docker compose up -d --no-build app
docker compose ps -a
curl -fsS http://127.0.0.1:3000/api/health
# 确认迁移退出码 0、健康检查和网关登录正常，再允许定时推送
docker compose up -d --no-build --no-deps scheduler
docker compose logs --tail=80 scheduler
```

若更改监听地址或端口，替换 curl 地址。健康检查只证明 Web 与数据库可用。启动后在「总览」查同步提交号、各栏目状态和积压；从「资讯」检查当天内容与卡片分页。首页可展示标明日期的最近一周往期，不代表今天会发送；首页试答不计入 IM 答题明细。用授权测试账号检查部门搜索、创建私有题库、个人订阅，使用专用测试群验证公开内容。确认 QA 答题后明细只入账一次，知识卡及日报能从标题进入对应订阅管理。不要拿生产群做试发。

### 3. 升级与回滚

先查明当前镜像摘要、配置、数据卷，选非推送时段，暂停流量并停所有副本。以下针对内置 PG，外部 PG 由 DBA 做等效快照。备份含个人信息，限制访问并转存到受控存储。

```bash
umask 077
docker compose stop scheduler app
docker compose exec -T db sh -ec 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > before-upgrade.dump
docker compose exec -T db pg_restore --list < before-upgrade.dump > /dev/null
```

备份不得覆盖上一份有效备份。确认可恢复后再改镜像版本，按步骤 2 启动；app 会先等待 migrate。迁移异常先检查 `docker compose logs migrate`，不要重置生产库。回滚时停止新版 app 和 scheduler，使用旧镜像与旧配置，将备份恢复到**独立空数据库**并切换连接，核对用户、订阅、任务与已发回执后再开启旧调度。快照后新增数据需另行核对补录，避免重复推送。禁止 `docker compose down -v`。

## 调度配置


### 定时推送限速

在部署的 `.env` 设置 `SCHEDULER_PUSH_INTERVAL_MS=1000`（默认），再执行
`docker compose up -d --no-build --force-recreate scheduler`。所有 scheduler 副本使用相同值、连接同一个数据库。
参数为 0 到 60000 的整数毫秒，0 表示关闭限速，非法值会阻止调度服务启动。
例如 500 表示约每秒最多放行 2 次，2000 表示约每分钟最多 30 次；这是上限，不保证送达速度。

订阅时间是任务入队时间，不是所有人同时收到的时间。个人、群、题目、知识与资讯共用一个发送额度，
Messaging 重试同样占用额度；限速不会替代上游 429 的退避，也不限制人工触发或其他应用。
沿用已有 PostgreSQL 状态表，不需要迁移。等待不增加任务重试次数。
1000 个同刻到期的任务按默认配置至少需约 17 分钟；应让高峰任务数 × 间隔加上接口耗时、
失败重试的余量，小于 `SCHEDULER_CATCH_UP_MINUTES`（默认 360 分钟），否则过期任务不会补发。
在管理员总览观察待处理和过期任务；调大 `SCHEDULER_BATCH_SIZE` 不会突破限速。

定时任务每轮只向发送接口请求一次。`429` 和 `503` 由调度器按 15、30、60 秒等指数退避重试，
常规等待最多 10 分钟，若服务端的 `Retry-After` 更长则遵从它。最多 8 轮（含首次），超出有效期不会补发。
明确拒绝不重试；请求超时或无法确认已受理时标记 `UNKNOWN`，先核对上游，不要直接补发。
已取得受理回执时只重试本地入账，耗尽后标记 `LOCAL_RECORDING_EXHAUSTED` 并保留回执。
`MESSAGING_RETRY_ATTEMPTS` 等发送端重试参数仅影响不经调度队列的调用。

### 数据库与网络

默认 Compose 使用同栈数据库。容器启动时从同一组 `POSTGRES_DB/USER/PASSWORD` 构建 `DATABASE_URL`，特殊字符自动编码，无需同步另一份 URL。仅接入外部库时配置 `DOCKER_DATABASE_URL`（此时 URL 凭据需自行编码）。`DATABASE_URL` 留给宿主机本地开发。

PG 不映射端口，备份、导入、运维使用 `docker compose exec/cp` 即可。如果确实需要宿主机数据库客户端，使用 `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db`，只映射 `127.0.0.1:${POSTGRES_PORT:-5432}`，不要开放到公网。

Web 默认绑定回环地址；本机网关可直接访问。若 Auth Hub 网关在其他机器，用 `APP_BIND_IP` 设置内网地址并限制网关来源，禁止用户绕过网关伪造身份头。精确的 `/api/card-events/qa-answer` 和 `/api/health` 不依赖浏览器登录；答题回调仍要求服务密钥。其他用户 API 必须走网关。

Dockerfile 默认使用 Debian Bookworm 和国内 apt/npm 镜像。海外 CI 或私有网络可以通过 build args 覆盖：

```bash
docker build \
  --build-arg APT_MIRROR=http://deb.debian.org/debian \
  --build-arg APT_SECURITY_MIRROR=http://deb.debian.org/debian-security \
  --build-arg NPM_REGISTRY=https://registry.npmjs.org \
  -t dailybits .
```

## 内容目录与旧版切换

1. 备份 PostgreSQL，记录旧镜像摘要。停掉所有旧 scheduler，再停旧 app，避免两套调度器同时运行。app、migrate 和 scheduler 使用同一版本镜像；建议锁定摘要，不仅看 latest。
2. 配置 `CONTENT_REPOSITORY=linqiuu/dailybits-content`（仅公开仓，固定 main）和 `CONTENT_SYNC_MINUTES=15`（2–1440，分钟）。同步请求匿名只读，不发送 GitHub Token。共享出口应考虑 GitHub 限流。只指向信任且已控制写权限的仓库，所有登记内容对站内公开且可推送到群。外部生产及 GitHub 写入不由本项目负责。
3. 执行上文的分阶段升级。迁移将原 DigestType 转为文本并创建 DigestChannel，保留订阅和日志，AI_NEWS / GITHUB_TRENDING 无需重订。回滚旧程序须同时恢复迁移前数据库备份，不能混跑。已支持上述 QA 契约的 card-service 不需要因本次迁移重部署。
4. 在管理员总览检查内容仓最近检查时间、提交号与各栏目今日状态。用卡片预览检查本期内容，确认消息标题中的管理链接可打开。首次启动调度器会同时处理到期订阅，应在非推送时段完成升级。没有正式日报时 **不会再抓取量子位、AIHOT 或 GitHub 热榜来填充**。

同步独立于工作日和订阅人数，启动即检查，之后按间隔检查。多副本共享 PG 领取权；提交号和北京时间日期均未变化时不重复下载文件。每次固定一个提交整批校验和事务安装，任何必需文件损坏时保留上一次成功版本，下轮再检查。日报 404 表示尚未出刊，显式 empty 表示无需发送；首个有效版本（含空刊）按日期与栏目冻结。请在首个订阅时段前至少一个同步周期上传。到点未出刊的任务在补发窗口内等待本地缓存，不消耗发送尝试；超窗或跨日不补发。默认工作日推送，新订阅默认 09:00 北京时间，每个目标每个资讯栏目一个时段，最多 100 个资讯订阅。

题库和知识库使用独立系统作者，按仓库、栏目 ID 和条目 ID 增量写入。修订不重置用户进度；单条遗漏不删除，整栏移除设为非公开并保留历史。已下架资讯可退订；恢复同一 ID 后有效订阅会继续。不要重用旧 ID 指向新主题。内部导入、内部编辑、部门可见性和原本地同步命令不变；不自动合并同名内容。内容仓协议见 [公开示例](https://github.com/linqiuu/dailybits-content)。

## 代理和内部镜像源

运行时代理和构建镜像源是两件事，不需要修改代码。三个应用容器共用 `DAILYBITS_IMAGE`，第三方 PG 镜像可以单独通过 `POSTGRES_IMAGE` 替换。镜像已构建或从内部仓库导入时，部署只需 `docker compose up -d --no-build`；容器启动不会安装 npm 依赖。

### 运行时外部访问

在 `.env` 中填写可从容器访问的 HTTP(S) 代理：

```dotenv
OUTBOUND_PROXY_URL=http://proxy.company.internal:3128
NO_PROXY=localhost,127.0.0.1,[::1],.company.internal,.company.com
OUTBOUND_HTTP_TIMEOUT_MS=60000
```

- 内容目录仅需放行 api.github.com 与 raw.githubusercontent.com。其他外部请求（如 Jina、兼容模型）也使用代理。
- `OUTBOUND_PROXY_URL` 优先；未填写时兼容 `http_proxy` / `HTTP_PROXY`、`https_proxy` / `HTTPS_PROXY`，小写优先。全部留空则直连。不使用 `ALL_PROXY`，当前仅支持 HTTP(S) 代理（HTTPS 目标使用 CONNECT）。
- `NO_PROXY` 支持域名及子域、可选端口和 `*`；不支持 CIDR。回环、常用私网 IP、短服务名、`.internal` / `.local` 和已配置内部服务主机始终直连。模型部署在内网 DNS 下时，将其域名加入 `NO_PROXY`。
- Directory/Messaging、card-service、答题补拉和旧部门接口使用明确的直连客户端，不会因设置了公网代理而被转发。代理不影响数据库连接或 Auth Hub 网关注入身份。
- 代理配置非法或不可达会明确失败，不会静默切换直连；新闻源失败也不会换源。没有自身超时的外部请求默认 60 秒；模型和 Jina 已有的超时保持不变。
- 配置仅在服务端使用；带认证的 URL 可由 Secret 注入，例如 `http://user:encoded-password@proxy:3128`，密码中的特殊字符需 URL 编码。不会把代理地址/凭证写进请求失败日志；不要把真实值提交到仓库。修改后需要重新创建 `app` / `scheduler`，不是只刷新网页。
- 容器内 `127.0.0.1` 是容器自身，不是宿主机。使用内网代理 DNS/IP；代理在宿主机时，可通过额外 Compose override 的 `extra_hosts: ["host.docker.internal:host-gateway"]` 并使用 `http://host.docker.internal:端口`。

仅更新代理配置：

```bash
docker compose up -d --no-build --force-recreate app scheduler
```

### 内部构建

下列设置在 Compose 插值用的 `.env` 或 `docker compose --env-file ...` 中填写；`DAILYBITS_ENV_FILE` 只控制容器运行时配置，不代替构建参数来源。

```dotenv
NPM_REGISTRY=https://npm.company.internal/repository/npm-group/
APT_MIRROR=http://apt.company.internal/debian
APT_SECURITY_MIRROR=http://apt.company.internal/debian-security
PRISMA_ENGINES_MIRROR=https://artifacts.company.internal/prisma
# 可选：内部镜像仓库中的等效 Bookworm 基础镜像
BASE_IMAGE=node:22-bookworm-slim
POSTGRES_IMAGE=postgres:16-bookworm
# 可选：构建 apt/npm/Prisma 下载所用代理，与运行时代理独立
BUILD_HTTP_PROXY=
BUILD_HTTPS_PROXY=
BUILD_NO_PROXY=localhost,127.0.0.1,.company.internal
```

这些参数会同时传入 `app` / `scheduler` / `migrate` 的构建。不配置内部源时保留国内 apt/npm 默认值，Prisma 引擎默认访问官方 `binaries.prisma.sh`；离线环境须提供兼容路径布局的引擎镜像或构建代理。npm 源应提供完整包代理，包括本项目的平台可选包，不能只有内部私有包。

锁文件使用 npm 官方 registry 的标准下载标识，保留版本和 integrity，`npm ci` 才能按 `NPM_REGISTRY` 重定向到内部源；不要把锁文件重新生成成固定的私有镜像地址。详见 [npm Registry 文档](https://docs.npmjs.com/using-npm/registry.html/)。配置了镜像不代表 npm 源能镜像 Prisma 引擎，也不影响 Git/SSH 克隆题库。

```bash
docker compose build app
docker compose up -d --no-build
```

需要登录 npm 源时，用 BuildKit Secret，不把 token 放入 build args。将公司提供的 `.npmrc` 放在构建上下文之外，并按内部 registry 主机与路径配置 token；例如 `//npm.company.internal/repository/npm-group/:_authToken=...`。若同时使用私有 CA，可加 `--secret id=company_ca,src=/opt/company-pki/ca-bundle.pem`：

```bash
docker build \
  --build-arg NPM_REGISTRY=https://npm.company.internal/repository/npm-group/ \
  --secret id=npmrc,src=/secure/dailybits.npmrc \
  -t dailybits:local .
docker compose up -d --no-build
```

`.npmrc`、环境文件、证书和私钥已排除出默认构建上下文；Secret 不复制进镜像。build args 中的源 URL 不得含密码；本机非 Docker 安装可使用 `npm ci --registry=内部源地址` 和仓库外的 npm 用户配置。

### 私有 HTTPS CA

若内部 HTTPS 源或代理拦截需要公司 CA，验证证书链和域名，不关闭 TLS 校验。构建 npm/Prisma 时使用上述 `company_ca` Secret；apt 的私有 HTTPS 源需要预先信任公司 CA 的 `BASE_IMAGE`。运行时将 CA PEM 放到宿主机 `/opt/company-pki/ca-bundle.pem`，使用可选 override：

```bash
docker compose -f docker-compose.yml -f docker-compose.ca.yml up -d --no-build
```

override 同时给 Web、Scheduler 和迁移进程设置 `NODE_EXTRA_CA_CERTS`，补充 Node 的公共根证书，不修改镜像。没有私有 CA 时不要加此 override。

本次网络适配不修改卡片 API 或数据库结构，只需更新 DailyBits Web/Scheduler 镜像；card-service 不必因此重新部署。若仍运行不支持 QA 幂等/游标补拉的很旧版 card-service，仍需按下方旧库升级前提先更新它。

## 从旧库导入数据

导入时先不要启动 `app` 和 `scheduler`，尤其是 `scheduler`，避免迁移中途触发推送。

```bash
docker compose up -d db
```

从旧库导出：

```bash
pg_dump "$OLD_DATABASE_URL" -Fc --no-owner --no-acl -f dailybits.dump
```

导入到新容器：

```bash
docker compose cp dailybits.dump db:/tmp/dailybits.dump
docker compose exec db pg_restore --clean --if-exists --no-owner --no-acl -U postgres -d dailybits /tmp/dailybits.dump
docker compose run --rm migrate
docker compose up -d app scheduler
```

如果你在 `.env` 中改了库名或用户，请同步替换 `pg_restore -U ... -d ...` 参数。

## 迁移注意事项

- 保留原有主键 ID。题目卡片的答题回调会用 `Question.id` 作为业务标识，导入时不要重新生成题目 ID。
- 导入完成后先看 `app` 日志，再启动或恢复 `scheduler`。
- 如果旧库和当前 Prisma schema 不完全一致，先还原到空库，再运行 `docker compose run --rm migrate` 补齐结构。
- `User.id` 使用 Auth Hub 稳定 ID；用户首次登录按唯一 UID/邮箱匹配旧用户，并事务迁移所有个人订阅和历史 `targetId`。若稳定 ID、UID、邮箱指向不同用户，将拒绝自动合并，需人工核对后迁移。
- 部门可见配置须保存 Directory 稳定 ID。旧部门名称不会拿来猜权限；导入后请在编辑页重新选择对应部门。未再次登录的旧用户部门集合为空，部门限定推送暂缓，登录后会同步。
- 先升级 card-service，再启用新 Scheduler，确保 QA 幂等发送和 `after_id` 游标可用。

## 调度与故障恢复

- 默认补发窗口为 360 分钟，可配置 `SCHEDULER_CATCH_UP_MINUTES`（1 到 1440）。首次启动不会回放历史；窗口外的漏发不自动补发。
- 同一订阅任务顺序发送；数据库租约防止多消费者重复领取；租约超时 15 分钟后恢复。发送快照和幂等键不随重试改变。
- `Retry-After` 不会被提前缩短。最多 8 次任务尝试，超过窗口记为失败。取消或失去内容权限的任务不再发送。
- 上游接收回执保存后，本地记账失败只补记日志。无法确认上游是否发出的任务标记待确认，避免盲目重发。
- Messaging 契约要求重试复用幂等键，但平台仅向公司上游透传该键，Mock 不保证相同消息 ID。上线需确认公司消息适配器的实际去重保证；网络短重试耗尽后标记待确认，不再进行无限补发。本项目不宣称跨所有上游的严格 exactly-once。
- 生产环境缺少推送配置会使 Scheduler 启动失败；开发模拟需明确 `PUSH_MOCK=true`，生产不能模拟成功。
- 管理员总览显示三类订阅规模、答题趋势、热门题库、任务状态、最近失败和答题补拉状态；不会展示卡片正文或密钥。
- 答题补拉每分钟执行，持久化递增游标，每轮最多 5000 条。接口回调与补拉共用幂等落库逻辑。

## 常用命令

```bash
docker compose ps
docker compose logs -f app
docker compose logs -f scheduler
docker compose restart app scheduler
docker compose down
```

删除整个数据库卷：

```bash
docker compose down -v
```
