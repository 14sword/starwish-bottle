# Changelog

All notable changes to this project will be documented in this file.

---

## [4.5.0] - 2026-05-19

### Added
- Capacitor Android 支持，GitHub Actions 自动构建 APK
- 内容安全三层防护：输入过滤 + AI 输出审核 + 用户举报
- 危机关键词检测，自动显示心理援助热线
- 管理后台 AI 质量监控面板
- 用户举报管理系统

### Changed
- AI 多供应商路由：Groq → Mimo → DeepSeek → SiliconFlow 四级轮换
- SSE 流式输出 + 非流式双重降级
- 离线优先架构：Service Worker stale-while-revalidate

---

## [4.4.1] - 2026-05-19

### Fixed
- Plus 购买按钮"未登录"问题（JWT Token 过期处理）
- 密码修改功能不可用
- 语言切换后页面内容不更新
- 升级计划后 UI 不刷新
- 用户切换时 Token 泄露
- 离线登录后 Token 恢复机制
- 模态框 display:none 覆盖 CSS .show 类
- 漂流瓶页面渲染函数未定义
- 心情记录日期格式不匹配

### Added
- 密码修改完整流程（前后端）
- 6 语言 × 84 条新增翻译键值
- Token 恢复机制，离线登录无缝切换在线

### Changed
- 密码最小长度从 6 改为 3

---

## [4.0.0] - 2026-05

### Added
- 管理后台：用户统计、内容审核、AI 质量监控、举报管理
- 6 语言国际化：中文 / English / 日本語 / 한국어 / Español / Français
- PWA 支持：Service Worker + manifest + 离线可用
- 心情追踪日历：月度热力图 + 连续天数统计
- Web Push 通知

### Changed
- UI 全面升级，统一间距和色彩系统
- 字体层级重构，品牌感强化

---

## [3.0.0] - 2026-05

### Added
- 用户系统：JWT 认证 + Token 自动刷新 + MongoDB 持久化
- 会员体系：Free / Plus（¥9.9 终身买断）
- Stripe 支付集成 + Demo 模式
- 配额系统：免费/Plus 差异化限额

---

## [2.0.0] - 2026-05

### Added
- 漂流瓶海洋场景：CSS 12+ 层视觉叠加
- 匿名投稿 + 心动点赞 + 举报机制
- 多轮对话：看完信可"回信"继续对话（最多 12 轮）
- AI 人格连续性：2 天未访问会温柔提及上次内容

---

## [1.0.0] - 2026-05

### Added
- 心事倾诉 → AI 回信核心流程
- AI 以"深夜陌生人"身份写 80-150 字手写感回信
- 情绪标签选择（焦虑 / 纠结 / 害怕 / 想冲 / 好奇 / 想骂人）
- CSS 海洋视觉场景 + Web Audio 音效