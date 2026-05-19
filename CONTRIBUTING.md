# Contributing Guide

感谢你对星愿瓶项目感兴趣！

## 工作流程

1. Fork 本仓库
2. 创建特性分支 (`git checkout -b feature/amazing-feature`)
3. 提交更改 (`git commit -m 'feat: add amazing feature'`)
4. 推送到分支 (`git push origin feature/amazing-feature`)
5. 创建 Pull Request

## Commit Message 规范

请遵循以下格式：

| 类型 | 说明 |
|------|------|
| `feat` | 新功能 |
| `fix` | 修复 bug |
| `docs` | 文档修改 |
| `style` | 代码格式（不影响功能） |
| `refactor` | 代码重构 |
| `test` | 添加或修改测试 |
| `chore` | 构建/工具/依赖维护 |

示例：

```bash
feat: add wechat login
fix: resolve drift bottle animation bug
docs: update API documentation
refactor: extract middleware chain from server.js
```

## 代码风格

- 使用 Vanilla JavaScript，无框架依赖
- 前端模块通过全局对象暴露（如 `API`、`UserSystem`、`I18n`）
- 后端使用 Node.js 原生 HTTP 模块
- 所有新增功能需同步更新 6 语言翻译键值（`i18n.js`）
- 提交前运行 `npm test` 确保所有测试通过

## Pull Request 规范

- PR 标题使用上述 commit message 格式
- 描述清楚做了什么、为什么做、怎么测试
- 涉及 UI 变更请附截图
- 涉及 API 变更请更新相关文档

## Issue 规范

- Bug 报告：描述复现步骤、期望行为、实际行为、环境信息
- 功能建议：描述使用场景、期望效果