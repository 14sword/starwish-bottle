# Changelog

All notable changes to this project will be documented in this file.

---

## [4.5.0] - 2026-05-19

### Added
- 语言切换时强制重新渲染页面，解决切换语言后内容不变的问题
- 修改密码功能（前端模态框 + 后端 `PUT /api/user/password` 端点）
- 401 自动跳转登录页机制
- 多轮对话回复流式输出（`/api/reply-stream`）

### Fixed
- Plus 按钮"未登录"问题：改用 `isLoggedIn()` 判断登录状态，修复 token 管理时序 Bug
- 密码修改 401 错误：新增完整 changePassword 端点
- 语言切换卡顿：新增 `rerenderCurrentPage()` 按页面类型强制重渲染

---

## [4.4.0] - 2026-05-18

### Added
- 管理后台：用户统计、内容审核、AI 质量监控、举报管理
- 用户数据导出（`GET /api/user/export`）
- 内容标记与审核（flag/report → admin moderate）
- Admin Token 认证（`X-Admin-Token` 头）
- 种子数据接口（`POST /api/admin/seed`）

### Changed
- 错误处理统一化：`_jsonResponse` 全局方法
- API 格式统一为 `{ error: '...' }`

---

## [4.3.0] - 2026-05-17

### Added
- 用户系统：JWT 认证（access + refresh token）
- 注册/登录/Token 自动刷新
- 用户资料页：昵称修改、密码修改、头像自动生成
- 账号注销（`DELETE /api/user/account`）
- 心情记录持久化（MongoDB）

### Changed
- 信件系统接入用户 ID，实现多用户隔离
- localStorage 降级模式支持独立用户数据

---

## [4.2.0] - 2026-05-16

### Added
- 漂流瓶匿名社交系统
- 漂流瓶投稿/随机获取/心动点赞/举报机制
- 每日漂流瓶限额
- CSS 海洋场景 12+ 层视觉效果

---

## [4.1.0] - 2026-05-15

### Added
- 心情追踪日历：每日情绪记录 + 连续天数统计
- 月度热力图可视化
- 心情趋势图（7-90 天）

---

## [4.0.0] - 2026-05-14

### Added
- 多 AI 供应商轮换（Groq → Mimo → DeepSeek → SiliconFlow）
- SSE 流式逐字输出
- 非流式降级回退
- 多轮对话（最多 12 轮）
- AI 回复质量评分与自动重试
- 内容安全三层防护（输入过滤 → 输出审核 → 用户举报）
- 危机关键词检测（自动显示心理热线）
- 6 语言国际化（中文/English/日本語/한국어/Español/Français）

### Changed
- 后端从单一 API 调用重构为多提供商轮换架构
- 前端从静态页面重构为 SPA 架构（Router + State + Components）

---

## [3.0.0] - 2026-05-10

### Added
- Service Worker 离线缓存（stale-while-revalidate）
- PWA 支持（manifest.json + icon.svg）
- Web Push 通知
- Docker 部署支持
- GitHub Actions CI/CD

---

## [2.0.0] - 2026-05-05

### Added
- Node.js 后端代理服务器
- AI 人格化系统（System Prompt + 情感连续性）
- 信件保存/删除/收藏
- 邮件回复通知

---

## [1.0.0] - 2026-05-01

### Added
- 初始版本发布
- 心事输入 + AI 回信（基础版）
- 情绪标签选择
- 纯前端静态页面