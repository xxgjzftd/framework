# framework

一个使用原生 TypeScript/JavaScript API 的前端响应式框架（当前仅客户端渲染，CSR）。

## 设计目标

- 不依赖模板语法或 TSX 语法糖。
- API 保持最小集合，不过度设计。
- 状态到 DOM 的更新链路可追踪、可测试、可做 TDD。

## 快速开始

```bash
npm install
npm run test
npm run dev
```

## 文档导航

- 文档总索引：`docs/README.md`
- 架构总览：`docs/architecture/overview.md`
- 响应式设计：`docs/architecture/modules/reactive.md`
- 渲染设计：`docs/architecture/modules/render.md`
- 测试总规范：`docs/test/policy/guidelines.md`
- 响应式测试规格：`docs/test/modules/reactive.md`
- 渲染测试规格：`docs/test/modules/render.md`

## 当前范围

- 仅 CSR，不包含 SSR/hydration。
- 更新调度为同步模型，`batch` 用于同步批处理。
- 以“显式依赖收集 + 细粒度更新”为核心行为约束。