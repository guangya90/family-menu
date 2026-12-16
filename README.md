# 今天吃什么 · 家庭点菜

家里点菜的小工具：早餐 / 中餐 / 晚餐，每餐可配甜点；按日历选到具体某一天；选好点「发送」，清单推到钉钉或微信。

- 手机、电脑同一套界面
- 多成员：每人用自己的名字 + 4 位 PIN 登录，菜品库共享，点餐记录各管各的
- 数据库：本地用 PGlite（免装 Postgres），线上用 Neon / Vercel Postgres

## 本地跑起来

```bash
npm install
cp .env.example .env.local     # 只需填 SESSION_SECRET，其余留空即可
npm run dev                    # http://localhost:3000
```

不配 `DATABASE_URL` 时自动用 PGlite，数据落在 `.data/pglite`，删掉这个目录就是重置。
第一次打开会要求注册成员，注册完即可开始。

## 部署到 Vercel

### 1. 建数据库

Vercel 控制台 → Storage → Create Database → **Neon**（Postgres）。创建后它会往项目里注入 `POSTGRES_URL` 等变量，本项目已自动识别，不用手动改名。

> 也可以自己建 Neon / Supabase，然后把连接串填成 `DATABASE_URL`。

### 2. 配环境变量

项目 → Settings → Environment Variables：

| 变量 | 必填 | 说明 |
|---|---|---|
| `SESSION_SECRET` | ✅ | 登录 cookie 的签名密钥。**必须换成随机串**，否则任何人都能伪造登录 |
| `POSTGRES_URL` | ✅ | 由 Neon 集成自动注入；手动接入时用 `DATABASE_URL` |
| `DINGTALK_WEBHOOK` | 二选一 | 钉钉群机器人地址 |
| `DINGTALK_SECRET` | 二选一 | 机器人安全设置选「加签」时必填 |
| `PUSHPLUS_TOKEN` | 二选一 | 推微信，见下方说明 |
| `SERVERCHAN_KEY` | 二选一 | 推微信的另一家，和 PushPlus 二选一 |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `MAIL_TO` | 可选 | 邮件兜底 |

生成 `SESSION_SECRET`：

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

推送配置**也可以在网页「设置」里填**，存数据库、即时生效、不用重新部署；环境变量优先级更高，适合不想让密钥进数据库的场景。

> **时区不用配**：Vercel 把 `TZ` 列为保留变量，设不进去，线上恒为 UTC。代码里已按 `Asia/Shanghai` 显式换算（见 `src/lib/date.ts`），所以北京时间 20:00 之后也不会把菜点成"明天"。

### 3. 部署

```bash
npx vercel          # 首次会要求登录授权
npx vercel --prod
```

或者把仓库连到 Vercel，之后每次 push 到 `main` 自动部署。

## 推送通道怎么选

| 通道 | 到哪 | 门槛 |
|---|---|---|
| 钉钉群机器人 | 钉钉 | 装钉钉，建个只有自己的群，加自定义机器人 |
| PushPlus | 微信 | 关注它的公众号，扫码拿 token，免费额度够家庭用 |
| Server酱 | 微信 | 同上，另一家服务，SendKey 形式 |
| 邮件 | 邮箱 | QQ 邮箱要用「授权码」不是登录密码 |

个人微信没有官方推送接口，想进微信只能走第三方服务号中转——所以上面两家都是「关注它的公众号 → 内容以消息形式落到微信」。

配多个通道时会**并发全发**，任意一个成功即视为成功，界面上分别显示每个通道的结果。

## 钉钉机器人怎么建

1. 手机钉钉 → 通讯录 → 建一个群（拉个人再踢掉，就剩自己）
2. 群右上角「…」→ 群设置 → 智能群助手 → 添加机器人 → 自定义
3. 安全设置勾「加签」，抄下 `SEC` 开头的密钥
4. Webhook 和密钥填到网页「设置」里，点「测试钉钉」

## 数据结构

```
members          成员（name, pin_hash, 4 位 PIN 用 scrypt 加盐）
dishes           菜品库（category: breakfast/lunch/dinner, kind: dish/dessert）
plans            某成员某天某餐的选菜（member_id + plan_date + category）
plan_items       选菜明细（plan_id + dish_id）
settings         推送配置键值对
push_logs        推送历史（成败、原因）
```

甜点不是第四餐，而是「某一餐的附属品类」：`category` 仍是三餐之一，`kind` 区分菜 / 甜点。所以一天的数据形态是 3 个 category × 2 种 kind，可以只填其中任意几格。

## 验证

```bash
npx tsc --noEmit                      # 类型检查
npm run build                         # 生产构建
node scripts/e2e-api.mjs              # 24 个接口用例（需先 npm run dev 或 npm run start）
node scripts/e2e-push-channels.mjs    # 14 个推送通道用例
```

`e2e-api.mjs` 里的「注册成员」用例在不重置数据库时会因同名成员已存在而失败，属预期。

## 技术选择说明

- **Next.js App Router + Route Handlers**：一个仓库搞定前后端，Vercel 原生支持。
- **PGlite 本地 / pg 线上**：同一套 SQL 两种驱动，本地不用装数据库，线上走真 Postgres。PGlite 在 Vercel 上会直接报错拦截（`/var/task` 只读），不会静默丢数据。
- **scrypt 加盐存 PIN**：4 位 PIN 熵很低，明文或裸 hash 都不可接受。
- **发送即推送，不做站内信箱**：用户要的是「手机上收到」，不是「登录网页看」。
