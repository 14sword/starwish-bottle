<div align="center">

# 🌙 星愿瓶 Star Wish Bottle

> 深夜情绪出口 — 把心事倒进瓶子，会有陌生人写信给你

一个基于 AI 的深夜情绪疗愈 Web App。在凌晨写下心事，AI 以"深夜陌生人"的身份回一封温暖的信，并支持多轮对话。漂流瓶机制让失眠者互相阅读彼此的故事，建立匿名情感连接。

[![CI](https://github.com/14sword/starwish-bottle/actions/workflows/ci.yml/badge.svg)](https://github.com/14sword/starwish-bottle/actions/workflows/ci.yml)
![Tests](https://img.shields.io/badge/Tests-262%20passed-brightgreen)
![Node](https://img.shields.io/badge/Node-%3E%3D16-339933)
![License](https://img.shields.io/badge/License-MIT-yellow)
![i18n](https://img.shields.io/badge/i18n-6%20languages-blue)

<br>

**[在线体验](http://localhost:3000)** · **[报告 Bug](https://github.com/14sword/starwish-bottle/issues)** · **[参与贡献](#-贡献指南)**

</div>

---

## 📝 项目简介

### 解决什么问题？

深夜是情绪最脆弱的时刻。很多人在凌晨两三点辗转难眠，想倾诉却找不到人——不想打扰朋友，不想在朋友圈暴露脆弱，心理咨询又门槛太高。

星愿瓶提供了一个**零门槛的情绪出口**：写下心事，AI 以一个"同样深夜未眠的陌生人"的身份回信，温暖但不说教，共情但不评判。

### 有什么特色？

- 🎭 **AI 人格化回信** — 不是冷冰冰的 AI 助手，而是一个有温度的"深夜陌生人"
- 🌊 **漂流瓶社交** — 匿名投稿，阅读其他失眠者的故事，建立情感共鸣
- 🎵 **沉浸式体验** — CSS 海洋场景 + Web Audio 音效，营造深夜氛围
- 🌍 **6 语言支持** — 中文 / English / 日本語 / 한국어 / Español / Français

### 适用场景

- 深夜情绪倾诉与自我疗愈
- AI 陪伴与情感支持类应用开发参考
- 全栈 Web 应用（PWA + REST API + 流式输出）技术演示

---

## ✨ 核心功能

- [x] **心事倾诉 → AI 回信** — 输入心事 + 选择情绪，AI 以"深夜陌生人"身份写 80-150 字手写感回信，SSE 流式逐字输出
- [x] **多轮对话** — 看完信可点击"回信"继续对话，最多 12 轮，AI 保持同一人语气
- [x] **漂流瓶海洋** — CSS 海洋场景（12+ 层视觉叠加），匿名投稿 + 心动点赞 + 举报机制
- [x] **心情追踪日历** — 每日记录情绪，连续天数统计，月度热力图可视化
- [x] **用户系统** — JWT 认证 + Token 自动刷新 + MongoDB 持久化 + Web Push 通知
- [x] **会员体系** — 免费/Plus（¥9.9 终身买断），Stripe 支付 + Demo 模式
- [x] **管理后台** — 用户统计、内容审核、AI 质量监控、举报管理
- [x] **6 语言国际化** — 一键切换，120+ 翻译键
- [x] **离线可用** — Service Worker 缓存，断网时所有功能正常
- [x] **Android APK** — GitHub Actions 自动构建，扫码即可安装

---

## 🛠️ 技术栈

| 层级 | 技术 |
|------|------|
| **前端** | HTML5 · CSS3 (纯 CSS 特效) · Vanilla JavaScript · PWA · Web Audio API · SSE |
| **后端** | Node.js · HTTP 模块 (无框架) · JWT · bcrypt |
| **数据库** | MongoDB (Mongoose) |
| **AI** | Groq · 小米 Mimo · DeepSeek · SiliconFlow (多供应商轮换) |
| **支付** | Stripe (一次性支付) |
| **推送** | Web Push API · VAPID |
| **移动端** | Capacitor (Android) |
| **部署** | Docker · PM2 · Nginx · GitHub Actions |
| **测试** | 自研测试框架 (262 tests) |

---

## 🚀 快速开始

### 方法一：使用 Homebrew 快捷启动（推荐 💡）
如果您是 macOS 用户，可以直接通过项目内置的 Homebrew 脚本一键启动：
```bash
# 赋予启动脚本执行权限并启动（会自动检查并拉起 MongoDB 数据库服务）
chmod +x ./homebrew/starwish-bottle-launcher.sh
./homebrew/starwish-bottle-launcher.sh
```
或者，您也可以直接通过 Homebrew 安装为系统全局命令并启动守护服务：
```bash
# 安装远程 Formula
brew install https://raw.githubusercontent.com/14sword/starwish-bottle/main/homebrew/starwish-bottle.rb

# 启动常驻后台服务
brew services start starwish-bottle
```

### 方法二：本地手动启动

#### 1. 环境要求
- Node.js >= 16
- MongoDB (可选，不配则用 localStorage 内存数据库降级)
- npm 或 yarn

#### 2. 安装并启动
```bash
git clone https://github.com/14sword/starwish-bottle.git
cd starwish-bottle
npm install
cp .env.example .env  # 编辑 .env 并填入 API 密钥
node server.js
# 浏览器打开 http://localhost:3000
```

### Docker 部署

```bash
docker compose up -d
```

---

## 📖 使用示例

### 写一封信

1. 注册/登录账号
2. 点击「写心事」，输入你此刻的心情
3. 选择情绪标签（焦虑 / 纠结 / 害怕 / 想冲 / 好奇 / 想骂人）
4. AI 会以"深夜陌生人"的身份，逐字为你写一封回信
5. 看完后可以点击「回信」继续对话

### 漂流瓶

1. 进入「漂流瓶海洋」页面
2. 浏览其他匿名用户的心事
3. 点击「心动」表达共鸣
4. 你也可以投稿自己的心事（匿名）

### 心情日历

1. 进入「心情」页面
2. 选择今日情绪，记录下来
3. 查看月度热力图和连续记录天数

---

## 📸 预览

| | |
|---|---|
| ![主页](asset/主页.png) | ![海上漂流瓶](asset/海上漂流瓶.png) |
| 主页 · 深夜情绪入口 | 漂流瓶海洋 · CSS 12 层视觉 |
| ![投递信件](asset/投递信件.png) | ![多语言](asset/多语言.png) |
| 写心事 · AI 逐字回信 | 6 语言切换 · 120+ 翻译键 |
| ![后台登录](asset/后台登录.png) | ![后台界面](asset/后台界面.png) |
| 管理后台 · 毛玻璃登录 | 后台面板 · 用户统计与审核 |

---

## 🎯 项目亮点

### 🌊 纯 CSS 深海场景

不使用 Canvas 或 WebGL，仅通过 CSS 渐变、动画和叠加层实现 12+ 层视觉效果——水母、气泡、光斑、波纹全部用 CSS 完成，GPU 加速，性能优异。

### 🎭 AI 人格化系统

通过精心设计的 System Prompt + 情感连续性机制（2 天未访问会温柔提及上次内容），让 AI 回复始终保持"同一个深夜陌生人"的人格，而非每次重置。

### 🔄 多 AI 供应商容灾

Groq → Mimo → DeepSeek → SiliconFlow 四级轮换，任一服务商故障自动切换，保证 7×24 可用。流式输出支持 SSE + 非流式双重降级。

### 🛡️ 内容安全三层防护

输入过滤 → AI 输出审核 → 用户举报，配合危机关键词检测（自动显示心理热线），确保社区安全。

### 📱 离线优先架构

Service Worker stale-while-revalidate 缓存策略，断网时所有功能正常运行（localStorage 降级），网络恢复后自动同步。

---

## 📊 测试覆盖

```
✅ 认证系统: 注册/登录/Token 刷新/密码校验
✅ 信件系统: CRUD/保存/删除/安全检查
✅ 漂流瓶: 投稿/获取/点赞/举报/限额
✅ 心情系统: 记录/统计/连续天数
✅ 支付系统: Checkout/Demo 模式/生命周期
✅ 管理后台: 统计/审核/反馈
✅ 配额系统: 免费/Plus 限额
✅ 安全模块: XSS/注入/危机检测
✅ 国际化: 6 语言 × 120+ 键值
✅ 端点测试: 全部 API 健康检查
─────────────────────────
📊 262 tests passed, 0 failed
```

---

## 🔮 未来计划

- [ ] 微信登录接入
- [ ] 信件图片/语音附件
- [ ] AI 情绪分析报告
- [ ] 社区匿名树洞（非漂流瓶模式）
- [ ] iOS App (Capacitor)
- [ ] 更多 AI 供应商接入（OpenAI / Claude）
- [ ] 信件模板市场

---

## 🤝 贡献指南

欢迎提出 Issue 和 Pull Request！详见 [CONTRIBUTING.md](CONTRIBUTING.md)。

---

## 📄 许可证

本项目基于 [MIT License](LICENSE) 开源。

---

## 👤 作者

- GitHub: [@14sword](https://github.com/14sword)

---

## 🙏 致谢

感谢所有深夜未眠的灵魂，是你们让这个项目有了意义。
