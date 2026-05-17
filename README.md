# 星愿瓶 Star Wish Bottle

> 深夜情绪出口 — 把心事倒进瓶子，会有陌生人写信给你

一个基于 AI 的深夜情绪疗愈 Web App。用户在凌晨写下心事，AI 以"深夜陌生人"的身份回一封温暖的信，并支持多轮对话。漂流瓶机制让用户阅读其他深夜失眠者的故事，建立匿名情感连接。

---

## 核心功能

### 1. 心事倾诉 → AI 回信
- 用户输入心事 + 选择当前情绪（焦虑/纠结/害怕/想冲/好奇/想骂人）
- AI 以"深夜陌生人"身份写一封 80-150 字的手写感回信
- **SSE 流式输出**，逐字显示，模拟真实打字节奏
- 情感连续性：2 天以上未访问会温柔提及上次内容

### 2. 多轮对话
- 看完信后可点击"回信"继续对话
- 最多保留 12 轮历史，AI 保持"同一个人"的语气
- 流式 + 非流式双重降级，保证对话不断

### 3. 漂流瓶海洋
- 游戏级 CSS 海洋场景（12+ 层视觉叠加）
- 真实用户匿名投稿，支持"心动"点赞 + 举报
- 每日限额，服务端校验

### 4. 心情追踪日历
- 每日记录情绪状态，连续记录天数统计
- 月度热力图可视化，数据云端同步

### 5. 用户系统
- JWT 认证（注册/登录/Token 自动刷新）
- MongoDB 持久化存储，换设备不丢数据
- 会员体系（免费/Plus ¥9.9/Pro ¥19.9）
- Web Push 通知

### 6. 管理后台
- `/admin` 页面：用户统计、内容审核、标记内容管理

---

## 技术架构

```
┌─────────────────────────────────────────┐
│  Frontend (PWA)                         │
│  index.html + app.js + styles.css       │
│  ├─ CSS-only atmospheric effects        │
│  ├─ Web Audio API synthesizer           │
│  ├─ SSE streaming parser                │
│  ├─ api.js (统一请求 + Token管理)        │
│  └─ Service Worker (stale-while-revalidate) │
├─────────────────────────────────────────┤
│  Backend (Node.js)                      │
│  server.js + 模块化后端                  │
│  ├─ config.js — 环境变量集中管理         │
│  ├─ db.js — MongoDB 连接池 + 索引        │
│  ├─ auth.js — JWT + bcrypt 认证          │
│  ├─ safety.js — 输入/输出安全审核         │
│  ├─ ai-quality.js — 回复质量评分+重试     │
│  ├─ quotas.js — 用户级配额管理           │
│  ├─ payment.js — Stripe 订阅支付         │
│  ├─ notifications.js — Web Push 通知     │
│  └─ 多 AI 提供商轮换 (Groq→Mimo→DeepSeek→SiliconFlow) │
├─────────────────────────────────────────┤
│  Storage                                │
│  MongoDB (users/letters/moods/drifts)    │
│  Service Worker Cache                   │
└─────────────────────────────────────────┘
```

---

## 环境变量

| 变量 | 说明 | 必填 |
|------|------|------|
| GROQ_API_KEY | Groq API 密钥 | 推荐 |
| MIMO_API_KEY | 小米 Mimo API 密钥 | 推荐 |
| DEEPSEEK_API_KEY | DeepSeek API 密钥 | 可选 |
| SILICONFLOW_API_KEY | SiliconFlow API 密钥 | 可选 |
| MONGODB_URI | MongoDB 连接地址 | 是 |
| JWT_SECRET | JWT 签名密钥 | 是 |
| STRIPE_SECRET_KEY | Stripe 支付密钥 | 可选 |
| VAPID_PUBLIC_KEY | Web Push 公钥 | 可选 |
| ADMIN_TOKEN | 管理后台密钥 | 可选 |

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
| `/api/drifts` | GET/POST | 是 | 漂流瓶 |
| `/api/user/profile` | GET/PUT | 是 | 用户信息 |
| `/api/user/quota` | GET | 是 | 配额查询 |
| `/api/pay/checkout` | POST | 是 | 创建支付 |
| `/api/admin/stats` | GET | Admin | 管理统计 |
| `/api/health` | GET | 否 | 健康检查 |

---

## 启动

```bash
cp .env.example .env   # 填入配置
npm install
node server.js
# 浏览器打开 http://localhost:3000
```

### Docker 部署
```bash
cp .env.example .env   # 填入配置
docker compose up -d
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
| Stripe 订阅 | 成熟的支付基础设施，支持多币种 |
