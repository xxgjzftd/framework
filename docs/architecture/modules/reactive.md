# 响应式系统设计（`src/reactive.ts`）

## 1. 模块职责与边界

响应式模块负责：
- 构建响应式数据节点（`StoreNode`、`Computed`、`Observer`）。
- 维护依赖图与同步调度（`track`、`trigger`、`syncObserver`、`batch`）。
- 管理作用域与清理（`Scope`、`onDispose`、`dispose`）。

边界：
- 不负责 DOM 创建、节点 patch、组件结构渲染（由 `src/render.ts` 负责）。
- 不提供异步优先级调度器，当前调度模型为同步批处理。

## 2. 核心概念

- `Signal<V>`：可调用读值单元，维护 `OBSERVERS` 订阅集合。
- `StoreNode<V>`：函数 + 代理对象，支持路径读写和子节点访问。
- `Observer`：带状态机的执行单元（`SYNCED` / `STALE` / `UNRESOLVED`）。
- `Computed<V>`：`Observer + Signal`，惰性求值并缓存。
- `Scope`：生命周期容器，承载子作用域与清理回调。
- `ObserverState`：调度状态枚举，定义同步阶段中的状态传播与收敛。

## 3. 工作流程

1. `createStore` 通过 `Proxy` 建立路径节点。
2. 读取信号时 `track` 建立双向依赖（`signal -> observer` 与 `observer -> signal`）。
3. 写入信号时 `trigger` 传播状态：直接依赖 `STALE`，间接依赖（经 computed）`UNRESOLVED`。
4. `trigger` 将待执行 observer 加入 `BatchedObservers`，并由 `batch` 在外层回调结束后集中排空。
5. `syncObserver` 解析祖先链和 computed 依赖，按需执行必要观察者。
6. `runObserver` 重跑前通过内部 `disposeInternal(observer, false)` 清理旧依赖与清理函数，避免脏订阅且不解绑父作用域。

## 4. API 设计

### 4.1 稳定级别分层

| 稳定级别 | 范围 | 约束 |
| --- | --- | --- |
| `Stable` | `createStore`、`createComputed`、`createObserver`、`watch`、`createScope`、`runWithScope`、`onDispose`、`dispose`、`batch`、`untrack`、`peek`、`isSignal`、`isComputed`、`isObserver`、`isStoreNode` | 对外长期使用接口，默认仅增量兼容。 |
| `Advanced` | `track`、`trigger`、`syncObserver`、`runObserver` | 面向内核协作和高阶场景，允许内部实现演进。 |
| `Internal` | `ROOT`、`PATH`、`VALUE`、`SELF`、`PARENT`、`CHILDREN`、`OBSERVERS`、`SIGNALS`、`ActiveScope`、`TrackingObserver`、`BatchedObservers` | 文件私有实现细节，不通过入口层导出。 |

### 4.2 兼容策略

- 默认策略：仅增量兼容。
- 不移除现有 API，不改变既有语义。
- 后续演进以新增能力和内部行为强化为主。
- 例外说明：本轮移除了 `flushObservers` 与品牌 symbol 导出（`OBSERVER`/`COMPUTED`/`SIGNAL`/`STORE_NODE`），属于破坏性变更，调用方需完成迁移。
- `createStore` / `createComputed` 新增可选 `equals` 比较器，默认使用 `Object.is`。
- 入口层不再暴露 internal 标识与运行时上下文变量。

## 5. 与其它系统协作点

- 与渲染模块：
  - `createObserver` 驱动动态 DOM 更新。
  - `createComputed` 支撑 `cond` / `repeat` 等派生渲染。
  - `isSignal` / `isStoreNode` 用于渲染分支选择。
  - `peek` / `untrack` 避免初始解析误收集依赖。
- 与测试模块：
  - 行为契约由 `docs/test/modules/reactive.md` 固化。
  - 关键风险由架构缺口测试 ID（`RCT-*`）追踪。

## 6. 不变量与约束

### 6.1 当前不变量

- 依赖边双向一致。
- 观察者每次重跑前必须先清理旧依赖。
- `Computed` 仅在输出值变化时向下游触发。
- `UNRESOLVED` 观察者必须先解析依赖再决定是否重跑。

### 6.2 当前实现约束

- Store 写入判等默认使用 `Object.is`；根节点写入支持可选自定义比较器。
- Computed 输出比较默认使用 `Object.is`，并支持可选自定义比较器。
- 调度模型为同步执行。
- 调度上下文由 `BatchedObservers`（待执行队列）驱动，队列由 `batch` 在外层回调结束后排空。
- `batch` 回调抛错时，仍会尽量排空当轮已入队 observer；排空结束后统一抛错（单错误原样抛出，多错误使用 `AggregateError`）。
- 当排空超过 `MAX_FLUSH_ITERATIONS` 时，立即终止本轮排空，将剩余队列中的 observer 状态归一为 `SYNCED` 并清空队列，再进入统一抛错流程。
- `batch` 非事务语义：不保证对已写入数据做回滚。
- 公开 `dispose` 仅接收 `scope` 单参数；`detachSelf` 仅作为内部清理策略，由内核路径（如 `runObserver`）使用。
- 替换父对象后，旧子节点引用保持旧值快照语义。

### 6.3 本轮已落地能力（P0）

- 观察者重入保护：observer 在执行中写回自身依赖时，不发生同步递归重入。
- 容错清理：`dispose` 会尽力执行全部 disposer，并在末尾抛出聚合错误。
- 调度防护：flush 过程具备固定最大迭代深度保护（`10000`）。
- 等值语义：`createStore` / `createComputed` 默认采用 `Object.is`，并支持自定义比较器。
- 高级触发契约：`trigger(computed)` 支持传播并入队下游 observer，不强制立即执行。
- 异步边界契约：`runWithScope` / `untrack` 明确仅在同步区间生效，不跨 `await` 自动传播。

## 7. 测试映射与阅读路径

测试映射：
- 规格：`docs/test/modules/reactive.md`
- 总则：`docs/test/policy/guidelines.md`
- 实际用例：`test/reactive.test.ts`

推荐阅读顺序：
1. 本文档
2. `docs/test/modules/reactive.md`
3. `test/reactive.test.ts`

## 8. 缺口优先级清单

### P0（本轮已落地）

- 重入与无限触发防护（`RCT-SCHED-001`、`RCT-SCHED-002`）已实现。
- `dispose` 容错清理（`RCT-DISP-001`）已实现。
- 子作用域手动销毁后的父子解绑语义（`RCT-DISP-002`）已实现。
- 内部导出边界治理（`RCT-INT-001`、`RCT-INT-002`）已实现。

### P1（待下一阶段补齐）

- 暂无（当前阶段核心缺口已补齐）。

### P2（演进项）

- 可选 scheduler 层（优先级/延迟策略）设计与契约化测试。

## 9. API 逐项审计矩阵

| 导出 API | 级别 | 现状能力 | 架构缺口（风险） | 目标行为（待实现） | 优先级 | 测试映射 ID |
| --- | --- | --- | --- | --- | --- | --- |
| `createStore` | Stable | 路径读写、父子路径联动、默认 `Object.is` 判等、根节点支持自定义比较器 | 直接改写 `store()` 返回对象会绕过 `trigger`（非目标行为） | 文档化非目标行为并保持当前语义 | P0 | `RCT-EQ-001` |
| `createComputed` | Stable | 惰性求值、缓存、循环依赖检测、默认 `Object.is` 比较、支持自定义比较器 | 无关键缺口 | 保持比较策略与生命周期语义文档同步 | P0 | `RCT-EQ-002` |
| `createObserver` | Stable | 立即/惰性执行，依赖收集与重跑清理 | observer 回调自触发可能同步递归重入 | 同一 observer 不应同步递归重入 | P0 | `RCT-SCHED-001` |
| `runObserver` | Advanced | 强制执行 observer，重建依赖 | 缺少重入限制和统一错误策略 | 明确重入行为与失败语义 | P0 | `RCT-SCHED-001` |
| `syncObserver` | Advanced | 祖先链同步，`UNRESOLVED` 依赖解析，后代 computed 递归规避 | 互相触发链路缺少最大深度保护 | 超过阈值时抛明确错误并终止本轮调度；剩余队列 observer 状态归一为 `SYNCED` | P0 | `RCT-SCHED-002` |
| `track` | Advanced | 建立双向依赖，子路径向父路径追踪 | 无关键缺口 | 明确追踪仅在同步上下文有效 | P0 | `RCT-ASYNC-001` |
| `trigger` | Advanced | `STALE/UNRESOLVED` 状态传播与 observer 入队调度，支持 `trigger(computed)` | 无关键缺口 | 明确允许范围与语义（传播并入队，不强制立即执行） | P0 | `RCT-ADV-001` |
| `batch` | Stable | 合并同一同步阶段更新，避免重复执行 | 异常路径下“排空与抛错”规则需明确 | 固定阈值防护 + 异常下尽量排空 + 阈值溢出时剩余 observer 状态归一并清队列 + 单错原样抛出/多错聚合抛出 | P0 | `RCT-SCHED-002` |
| `createScope` | Stable | 作用域所有权与父子层级 | 子作用域手动销毁后的父集合语义未定义 | 手动销毁后不应被父作用域重复处置 | P0 | `RCT-DISP-002` |
| `runWithScope` | Stable | 在目标 scope 内执行回调并恢复上下文 | 无关键缺口 | 明确仅保证同步区间上下文，不跨 `await` 自动传播 | P0 | `RCT-ASYNC-001` |
| `onDispose` | Stable | 注册清理函数；无活动作用域时 no-op | 无关键缺口 | 与 `dispose` 容错策略保持一致 | P0 | `RCT-DISP-001` |
| `dispose` | Stable | 递归销毁 scope/observer，解绑依赖并执行 disposer | disposer 抛错时会提前中断，后续清理无法执行 | 公开 `dispose(scope)` 单参数；内部 `detachSelf` 仅内核使用，并尽力清理后聚合错误 | P0 | `RCT-DISP-001` |
| `untrack` | Stable | 关闭同步读取追踪 | 无关键缺口 | 明确仅作用于同步区间，不跨 `await` 自动传播 | P0 | `RCT-ASYNC-001` |
| `peek` | Stable | 非追踪读取语法糖 | 无关键缺口 | 用于替代 `untrack(() => signal())` 样板调用 | P0 | - |
| `watch` | Stable | 监听 source 变化并回调（支持 `immediate` 与自定义比较器） | 无关键缺口 | callback 不参与依赖收集，回调仅由 source 变化驱动 | P0 | - |
| `isSignal` / `isComputed` / `isObserver` / `isStoreNode` | Stable | 基于内部注册表（`WeakSet`）的类型守卫 | 对象必须由内核创建并完成注册，外部伪造对象无法命中 | 明确守卫基于内核注册，不把品牌符号作为判定依据 | P0 | `RCT-INT-001` |
| `ObserverState` | Stable | 明确定义状态枚举 | 状态迁移规则分散在实现细节中 | 附录给出规范化状态迁移表 | P1 | `RCT-ADV-001` |
| `ROOT` / `PATH` / `VALUE` / `SELF` / `PARENT` / `CHILDREN` / `OBSERVERS` / `SIGNALS`（非导出） | Internal | 支撑 store 图和依赖结构 | 外部依赖内部结构将导致升级脆弱性 | 标记为 Internal，不通过入口层暴露 | P0 | `RCT-INT-002` |
| `ActiveScope` / `TrackingObserver` / `BatchedObservers`（非导出） | Internal | 运行时上下文容器 | 外部读写可能破坏调度不变量 | 标记为 Internal，不通过入口层暴露 | P0 | `RCT-INT-002` |
| 类型导出：`Computed`、`ComputedGetter`、`Getter`、`Observer`、`Scope`、`Setter`、`Signal`、`StoreNode` | Stable（类型层） | 提供 TS 类型契约 | 运行时行为与类型语义可能出现偏差 | 保持类型文档与运行时契约同步 | P2 | - |

## 10. 术语与状态机附录

### 10.1 术语

- `SYNCED`：当前 observer 已与依赖图收敛，无需执行。
- `STALE`：当前 observer 已确定需要执行。
- `UNRESOLVED`：当前 observer 是否执行依赖于上游 computed 的重算结果。

### 10.2 典型状态迁移

| 事件 | 当前状态 | 下一状态 | 说明 |
| --- | --- | --- | --- |
| `createObserver(..., true)` 创建后 | - | `STALE` | 初始待同步。 |
| 普通 observer 首次执行完成 | `STALE` | `SYNCED` | 通过 `runObserver` 建立依赖后收敛。 |
| `trigger(signal)` 命中直接依赖 | `SYNCED` | `STALE` | 直接订阅者进入待执行。 |
| `trigger(signal)` 经 computed 向上游传播 | `SYNCED` | `UNRESOLVED` | 依赖图需先解析 computed 变化。 |
| `syncObserver` 解析后判定无需重跑 | `UNRESOLVED` | `SYNCED` | 上游值未变化，当前 observer 收敛。 |
| `syncObserver` 解析后判定需重跑 | `UNRESOLVED` | `STALE -> SYNCED` | 先进入待执行，再 `runObserver` 收敛。 |

### 10.3 当前已契约化并由测试保护的状态机风险

- 同一 observer 在执行中同步触发自身：通过重入保护与测试用例覆盖。
- 互相触发链路可能形成长链/循环：通过最大迭代阈值保护与恢复性测试覆盖。
