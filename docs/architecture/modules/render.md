# 渲染系统设计（`src/render.ts`）

## 1. 模块职责与边界

渲染模块负责将 `Renderable` 转换为 DOM，并在信号变化后执行最小化更新。

边界：
- 包含：`resolve`、`insert`、`active`、`patch`、属性/事件绑定、列表渲染。
- 不包含：模板编译、SSR/hydration、全量虚拟 DOM 树引擎。

## 2. 核心概念

- `Renderable`：渲染输入联合类型。
- `VNode`：内部轻量节点表示（`Node | null | string`）。
- `ResolveResult`：`nodes + pending`，其中 `pending` 为待激活信号区间。
- `hold`：动态区块最小锚点约束，保证 patch 可执行。

## 3. 工作流程

1. `insert` 调用 `resolve(renderable)`，得到 `VNode[] + pending`。
2. 通过 `real` 将 `VNode` 实体化并插入父节点。
3. 对每个 `pending` 区间调用 `active` 建立动态绑定。
4. 信号变化后，`active` 执行 `resolve(value, true)`。
5. `patch(oldNodes, nextVNodes)` 完成复用、删除与重排。
6. 对更新结果中的新 `pending` 递归建立绑定。

## 4. API 设计

- `insert(renderable, parent, anchor?)`：渲染入口。
- `attr(el, name, value)`：HTML attribute 绑定（静态/信号）。
- `prop(el, key, value)`：DOM property 绑定（静态/信号）。
- `on(el, event, handler)`：作用域感知的事件注册与自动清理。
- `cond(condition, whenTrue, whenFalse?)`：条件渲染封装。
- `repeat(list, renderFn, keyFn?)`：列表渲染（Store 索引缓存 / 信号 key 缓存）。

## 5. 与其它系统协作点

- 与响应式模块：
  - `createObserver` 驱动动态区块更新。
  - `createComputed` 支撑 `cond` 和 `repeat` 派生列表。
  - `createScope`/`runWithScope`/`dispose` 管理列表项生命周期。
  - `isSignal`/`isStoreNode` 用于分支策略。
- 与测试模块：行为契约由 `docs/test/modules/render.md` 固化。

## 6. 不变量与约束

不变量：
- 动态区块节点数组不能为空（由 `hold` 保证）。
- `pending` 采用索引区间，而非节点引用。
- patch 后节点顺序与目标渲染结果一致。

实现约束：
- `reuse` 仅处理文本节点与注释占位复用。
- `repeat(StoreNode<T[]>)` 当前侧重索引缓存与尾部增删。
- 普通信号列表重排依赖 `keyFn` 稳定性。

## 7. 测试映射与阅读路径

测试映射：
- 规格：`docs/test/modules/render.md`
- 总则：`docs/test/policy/guidelines.md`
- 实际用例：`test/render.test.ts`

阅读顺序：
1. 本文档
2. `docs/test/modules/render.md`
3. `test/render.test.ts`

## 8. 已知限制与演进方向

已知限制：
- 不覆盖 SSR/hydration。
- `repeat(StoreNode<T[]>)` 分支当前未使用 `keyFn`。

演进方向：
- 明确并扩展 Store 列表分支在重排场景下的策略。
- 在保持最小 API 的前提下补充高价值渲染能力。