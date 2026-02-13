# 响应式系统设计（`src/reactive.ts`）

## 1. 模块职责与边界

响应式模块负责：
- 构建响应式数据节点（`StoreNode`、`Computed`、`Observer`）。
- 维护依赖图与调度（`track`、`trigger`、`syncObserver`）。
- 管理作用域与清理（`Scope`、`onDispose`、`dispose`）。

边界：不负责 DOM 创建、节点 patch、组件结构渲染。

## 2. 核心概念

- `Signal<V>`：可调用读值单元，维护 `OBSERVERS`。
- `StoreNode<V>`：函数 + 代理对象；支持路径读写和子节点访问。
- `Observer`：带状态机的执行单元（`SYNCED`/`STALE`/`UNRESOLVED`）。
- `Computed<V>`：`Observer + Signal`，惰性求值并缓存。
- `Scope`：生命周期容器，承载子作用域与清理回调。

## 3. 工作流程

1. `createStore` 通过 `Proxy` 建立路径节点。
2. `runObserver` 执行观察者并在执行期设置 `TrackingObserver`。
3. 读取信号时 `track` 建立双向依赖（`signal -> observer` 与 `observer -> signal`）。
4. 写入信号时 `trigger` 传播状态：直接依赖 `STALE`，间接依赖 `UNRESOLVED`。
5. `syncObserver` 在需要时解析依赖链并执行必要观察者。
6. 观察者重跑前由 `dispose` 清理旧依赖和旧清理函数，避免脏订阅。

## 4. API 设计

核心 API：
- `createStore(source)`：创建基础/结构化响应式状态。
- `createComputed(getter, init?)`：创建惰性派生信号。
- `createObserver(callback, lazy?)`：创建副作用观察者。
- `batch(callback)`：合并同一同步阶段多次更新。
- `untrack(callback)`：在回调内禁用依赖收集。

生命周期 API：
- `createScope(detached?)`
- `runWithScope(scope, callback)`
- `onDispose(disposer)`
- `dispose(scope)`

类型守卫 API：
- `isSignal`、`isComputed`、`isObserver`、`isStoreNode`

## 5. 与其它系统协作点

- 与渲染模块：
  - `isSignal`/`isStoreNode` 用于渲染分支选择。
  - `createObserver` 驱动动态 DOM 更新。
  - `createComputed` 支撑 `cond`/`repeat` 派生渲染。
  - `untrack` 避免初始解析误收集依赖。
- 与测试模块：行为契约由 `docs/test/modules/reactive.md` 固化。

## 6. 不变量与约束

不变量：
- 依赖边双向一致。
- 观察者每次重跑前必须先清理旧依赖。
- `Computed` 仅在值变化时向下游触发。
- `UNRESOLVED` 必须先解析依赖再决定是否重跑。

实现约束：
- Store 写入判等使用 `===`。
- 调度模型为同步执行。
- 替换父对象后，旧子节点引用保持旧值快照语义。

## 7. 测试映射与阅读路径

测试映射：
- 规格：`docs/test/modules/reactive.md`
- 总则：`docs/test/policy/guidelines.md`
- 实际用例：`test/reactive.test.ts`

阅读顺序：
1. 本文档
2. `docs/test/modules/reactive.md`
3. `test/reactive.test.ts`

## 8. 已知限制与演进方向

已知限制：
- 无异步优先级调度。
- 复杂图更新策略仍以同步确定性为优先。

演进方向：
- 在保证可预测性的前提下引入可选调度层。
- 细化内部调试可观测性（图状态与执行轨迹）。