<div align="center">

# 星愿瓶 Star Wish Bottle

**深夜情绪出口 — 把心事倒进瓶子，会有陌生人写信给你**

一个基于 AI 的深夜情绪疗愈 Web App。用户在凌晨写下心事，AI 以"深夜陌生人"的身份回一封温暖的信。漂流瓶机制让用户阅读其他深夜失眠者的故事，建立匿名情感连接。

[![CI](https://github.com/user/starwish-bottle/actions/workflows/ci.yml/badge.svg)](https://github.com/user/starwish-bottle/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-%3E%3D16-green.svg)](https://nodejs.org)

</div>

---

## 核心功能

| 功能 | 说明 |
|------|------|
| **心事倾诉 → AI 回信** | 输入心事 + 选择情绪，AI 以"深夜陌生人"身份写 80-150 字手写感回信，SSE 流式输出 |
| **多轮对话** | 看完信可点击"回信"继续对话，最多 12 轮，AI 保持同一人语气 |
| **漂流瓶海洋** | CSS 海洋场景（12+ 层视觉叠加），匿名投稿 + 心动点赞 + 举报 |
| **心情追踪日历** | 每日记录情绪，连续天数统计，月度热力图，云端同步 |
| **用户系统** | JWT 认证 + Token 自动刷新 + MongoDB 持久化 + Web Push 通知 |
| **管理后台** | `/admin` 页面：用户统计、内容审核、AI 质量监控 |
| **6 语言** | 中文 / English / 日本語 / 한국어 / Español / Français |

---

## 技术栈

```
Frontend (PWA)                  Backend (Node.js)               Infrastructure
├─ index.html (SPA)             ├─ server.js (HTTP 静态服务)     ├─ MongoDB (数据持久化)
├─ app.js (主逻辑)              ├─ auth.js (JWT + bcrypt)       ├─ Docker + PM2 (部署)
├─ styles.css (CSS-only 特效)   ├─ safety.js (内容安全)         ├─ GitHub Actions (CI/CD)
├─ api.js (统一请求)            ├─ ai-quality.js (质量评分)     └─ Capacitor (Android)
├─ i18n.js (6 语言)             ├─ payment.js (Stripe 支付)
├─ audio-engine.js (Web Audio)  ├─ quotas.js (配额管理)
└─ sw.js (缓存策略)             └─ notifications.js (Web Push)
```

---

## 快速开始

### 本地开发

```bash
git clone https://github.com/user/starwish-bottle.git
cd starwish-bottle
cp .env.example .env        # 填入配置
npm install
node server.js
# 浏览器打开 http://localhost:3000
```

### Docker 部署

```bash
cp .env.example .env        # 填入配置
docker compose up -d
```

### Android APK

推送代码到 GitHub 后，Actions 自动构建 APK。或本地构建：

```bash
npm run build && npx cap sync && npx cap open android
```

---

## 环境变量

| 变量 | 说明 | 必填 |
|------|------|------|
| `GROQ_API_KEY` | Groq API 密钥 | 推荐 |
| `MIMO_API_KEY` | 小米 Mimo API 密钥 | 推荐 |
| `DEEPSEEK_API_KEY` | DeepSeek API 密钥 | 可选 |
| `SILICONFLOW_API_KEY` | SiliconFlow API 密钥 | 可选 |
| `MONGODB_URI` | MongoDB 连接地址 | 是 |
| `JWT_SECRET` | JWT 签名密钥 | 是 |
| `STRIPE_SECRET_KEY` | Stripe 支付密钥 | 可选 |
| `VAPID_PUBLIC_KEY` | Web Push 公钥 | 可选 |
| `ADMIN_TOKEN` | 管理后台密钥 | 可选 |

---

## API 端点

| 端点 | 方法 | 认证 | 说明 |
|------|------|------|------|
| `/api/generate-stream` | POST | 否 | 生成信件（SSE 流式） |
| `/api/reply-stream` | POST | 否 | 多轮回复（SSE 流式） |
| `/api/auth/signup` | POST | 否 | 注册 |
| `/api/auth/login` | POST | 否 | 登录 |
| `/api/auth/refresh` | POST | 否 | 刷新 Token |
| `/api/letters` | GET/POST | 是 | 信件 CRUD |
| `/api/moods` | GET/POST | 是 | 心情记录 |
| `/api/moods/stats` | GET | 是 | 心情统计 |
| `/api/drifts` | GET/POST | 是 | 漂流瓶 |
| `/api/user/profile` | GET/PUT | 是 | 用户信息 |
| `/api/user/quota` | GET | 是 | 配额查询 |
| `/api/pay/checkout` | POST | 是 | 创建支付（¥9.9 终身） |
| `/api/admin/stats` | GET | Admin | 管理统计 |
| `/api/health` | GET | 否 | 健康检查 |

---

## 项目结构

```
starwish-bottle/
├── .github/workflows/      # GitHub Actions
│   ├── ci.yml              #   测试 + 健康检查
│   └── android.yml         #   Android APK 构建
├── scripts/                # 工具脚本
│   ├── deploy.sh           #   一键部署
│   └── migrate-localstorage.js  # 数据迁移
├── tests/                  # 测试套件 (262 tests)
│   └── run.js              #   Node.js 测试运行器
│
├── index.html              # 前端入口 (SPA)
├── styles.css              # 样式 (CSS-only 特效)
├── app.js                  # 主应用逻辑
├── api.js                  # 前端 API 客户端
├── i18n.js                 # 国际化 (6 语言)
├── audio-engine.js         # Web Audio 合成器
├── user-system.js          # 用户系统 (JWT)
├── mood-tracker.js         # 心情追踪
├── sw.js                   # Service Worker
├── manifest.json           # PWA 清单
├── icon.svg                # 应用图标
│
├── server.js               # 后端服务器
├── auth.js                 # JWT + bcrypt 认证
├── safety.js               # 输入/输出安全审核
├── ai-quality.js           # AI 回复质量评分
├── payment.js              # Stripe 支付 (¥9.9 终身)
├── quotas.js               # 用户级配额管理
├── notifications.js        # Web Push 通知
├── config.js               # 环境变量集中管理
├── db.js                   # MongoDB 连接池 + 索引
│
├── admin.html              # 管理后台页面
├── capacitor.config.json   # Android 打包配置
├── package.json            # 依赖声明
├── Dockerfile              # 容器构建
├── docker-compose.yml      # Docker 编排
├── nginx.conf              # 反向代理配置
├── ecosystem.config.js     # PM2 生产配置
├── .env.example            # 环境变量模板
└── LICENSE                 # MIT 协议
```

---

## 设计决策

| 决策 | 原因 |
|------|------|
| CSS-only 视觉效果 | 轻量、GPU 加速、无需 Canvas |
| MongoDB 持久化 | 换设备不丢数据，支持多端同步 |
| SSE 而非 WebSocket | 单向推送足够，实现更简单 |
| 多 AI 提供商轮换 | 保证可用性，单点故障不影响体验 |
| CSP nonce | 消除 unsafe-inline，防止 XSS |
| 用户级配额 | 区分免费/付费，引导转化 |
| ¥9.9 终身买断 | 低门槛，一次付费永久使用 |

---

## License

[MIT](LICENSE)
