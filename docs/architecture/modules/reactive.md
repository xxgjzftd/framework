# 响应式系统设计（`src/reactive.ts`）

## 1. 模块目标与边界
- 目标：提供统一的响应式运行时，覆盖状态读写、派生计算、副作用执行、作用域清理和同步调度。
- 目标：保证依赖关系可追踪、更新行为可预测、错误语义可归一。
- 边界：不负责 DOM 创建与 patch（由 `src/render.ts` 负责）。
- 边界：不提供异步优先级调度；当前模型仅保证同步批处理语义。

## 2. 运行时模型
- `Signal`：可读响应式值，维护“被哪些 `Observer` 订阅”。
- `StoreNode`：可调用、可按路径访问的响应式节点；根与子路径共享同一数据源。
- `Observer`：副作用执行单元，拥有状态机 `SYNCED` / `STALE` / `UNRESOLVED`。
- `Computed`：同时具备 `Signal + Observer` 属性；惰性求值并缓存结果。
- `Scope`：生命周期所有权容器，管理子作用域与清理回调。
- 状态机语义：
  - `SYNCED`：当前已收敛，无需执行。
  - `STALE`：当前已确认需要重跑。
  - `UNRESOLVED`：是否重跑取决于上游 `Computed` 是否实际变化。

## 3. 核心流程
1. `createStore` 基于 `Proxy` 构建路径节点，读取时可追踪，写入时可触发。
2. `track` 在读取阶段建立双向依赖边（`signal -> observer` 与 `observer -> signal`）。
3. `trigger` 将直接依赖标记为 `STALE`，将经 `Computed` 传播的依赖标记为 `UNRESOLVED`。
4. 调度队列由 `batch` 驱动：同一同步阶段内去重并合并 observer 执行。
5. `syncObserver` 按祖先链与依赖图解析顺序，只执行必要 observer。
6. `runObserver` 每轮执行前先清理旧依赖与旧 disposer，再重建本轮依赖。

## 4. API 合同（分组）
### 4.1 Stable（外部长期使用）
- `createStore`：创建响应式源；根写入可配置 `equals`，子路径写入使用默认 `Object.is` 语义。
- `createComputed`：创建惰性派生值；仅在结果变化时触发下游，可配置 `equals`。
- `createObserver`：创建副作用；默认立即执行，`lazy=true` 时延迟执行。
- `watch`：监听 `source` 值变化；支持 `immediate` 与 `equals`。
- `createScope`：创建作用域；可选择 `detached` 以脱离父作用域管理。
- `runWithScope`：在指定作用域内执行同步逻辑并恢复上下文。
- `onDispose`：向当前活动作用域注册清理函数。
- `dispose`：递归销毁作用域并执行清理，保证依赖解绑。
- `batch`：合并同一同步阶段的 observer 执行，避免重复重跑。
- `untrack`：在同步区间内禁用依赖追踪。
- `peek`：读取信号当前值且不建立依赖（`untrack` 语法糖）。
- `isSignal` / `isComputed` / `isObserver` / `isStoreNode`：运行时类型守卫，基于内部注册表。
- `ObserverState`：公开状态机枚举，表达调度状态。

### 4.2 Advanced（内核协作与高阶场景）
- `runObserver`：强制执行指定 observer 并重建依赖图。
- `track`：手动建立当前追踪 observer 与 signal 的订阅关系。
- `trigger`：手动触发信号传播与 observer 入队。
- `syncObserver`：将 observer 从当前状态收敛到最新状态。

### 4.3 Internal（实现细节，不对外承诺）
- 符号键：`ROOT`、`PATH`、`VALUE`、`SELF`、`PARENT`、`CHILDREN`、`OBSERVERS`、`SIGNALS`。
- 运行时上下文：`ActiveScope`、`TrackingObserver`、`BatchedObservers`。
- 约束：外部逻辑不应依赖 Internal 结构或其可见性。

### 4.4 核心类型契约
- `Signal<V>`：`() => V` + 订阅集合。
- `StoreNode<V>`：`Signal` 的可写路径化扩展，支持函数式 setter。
- `Observer`：`Scope` 扩展，持有 `callback`、依赖集合与 `state`。
- `Computed<V>`：`Observer & Signal<V>`。
- `Scope`：`parent`、`children`、`disposers`、`level` 生命周期元数据。
- 辅助类型：`Getter`、`Setter`、`EqualityFn`、`ComputedGetter`、`WatchOptions`。

## 5. 不变量与错误语义
- Observer 每次重跑前应先清理旧依赖；依赖切换后旧分支不应继续触发。
- `Computed` 仅在结果发生语义变化时触发下游。
- `UNRESOLVED` observer 应先解析上游依赖，再决定是否执行。
- 调度溢出保护：超过 `MAX_FLUSH_ITERATIONS` 时应终止本轮排空并抛错。
- `dispose` 应尽力执行全部 disposer，再统一抛出聚合错误。
- `batch` 回调异常与排空异常可合并为 `AggregateError`；`batch` 非事务语义，不回滚已写入数据。
- `Computed` 自循环或间接循环读取应抛出循环依赖错误。

## 6. 协作关系
- 与 `render` 模块：渲染层通过 `createObserver` 绑定动态区间，通过 `isSignal`/`isStoreNode` 分流策略。
- 与测试模块：行为契约由 `docs/test/modules/reactive.md` 定义，具体用例位于 `test/reactive.test.ts`。
- 与通用规范：测试编写与命名遵循 `docs/test/policy/guidelines.md`。

## 7. 已知限制与非目标
- `runWithScope` 与 `untrack` 仅保证同步区间语义，不跨 `await` 自动传播上下文。
- 直接改写 `store()` 返回对象属于非目标行为，不保证触发响应式更新。
- 当前仅提供同步批处理调度；不包含优先级、时间片或任务队列分层能力。
