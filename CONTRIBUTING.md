# Contributing Guide

感谢你对星愿瓶项目的关注！

## 提交流程

1. Fork 本仓库
2. 创建功能分支 (`git checkout -b feature/amazing-feature`)
3. 提交更改 (`git commit -m 'feat: add amazing feature'`)
4. 推送到分支 (`git push origin feature/amazing-feature`)
5. 创建 Pull Request

## Commit Message 规范

本项目使用约定式提交（Conventional Commits）：

| 类型 | 说明 |
|------|------|
| `feat` | 新功能 |
| `fix` | 修复 Bug |
| `docs` | 文档修改 |
| `style` | 格式修改（不影响代码逻辑） |
| `refactor` | 代码重构 |
| `test` | 测试相关 |
| `chore` | 构建/工具链变更 |

示例：

```bash
feat: add multi-turn conversation support
fix: resolve token refresh race condition
docs: update API documentation
refactor: extract AI provider rotation into separate module
test: add edge case tests for letter CRUD
```

## 开发环境

```bash
# 安装依赖
npm install

# 启动开发服务器
node server.js

# 运行测试
npm test
```

## 代码风格

- 使用 4 空格缩进
- 遵循项目现有的代码风格
- 变量和函数使用 camelCase 命名
- 保持函数简短、单一职责

## Pull Request 要求

- PR 描述清楚做了什么、为什么做
- 涉及 API 变更需更新相关文档
- 新功能需包含基本测试
- 确保现有测试全部通过