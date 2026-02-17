# `reactive.ts` 单元测试规格（TDD）

本文档定义响应式模块的测试组织方式与最小覆盖要求，配合 `docs/test/policy/guidelines.md` 使用。

## 1. 文档目标与范围

- 目标：把“行为契约”转为可执行测试用例，支持稳定 TDD。
- 范围：`src/reactive.ts` 的状态、派生、调度、作用域与类型守卫。
- 非范围：DOM 渲染行为（见 `docs/test/modules/render.md`）。

## 2. 测试文件组织

- 测试文件：`test/reactive.test.ts`
- 推荐分组顺序：
  1. 状态与派生：`createStore`、`createComputed`
  2. 观察者与生命周期：`createObserver`、`runObserver`、`createScope`、`dispose`
  3. 调度：`track`、`trigger`、`syncObserver`、`batch`、`untrack`
  4. 类型守卫：`isSignal`、`isComputed`、`isObserver`、`isStoreNode`

## 3. 用例优先级分层

### P0（必须）

- 核心契约正确性：读写、依赖收集、触发与同步。
- 生命周期正确性：重跑清理、作用域销毁、依赖解绑。
- 调度正确性：`STALE` / `UNRESOLVED` 状态传播与批处理时机。

### P1（建议）

- 边界与异常：空值、循环依赖、异常恢复、嵌套作用域。
- 复杂依赖图：链式、菱形、祖先链同步。

### P2（回归强化）

- 历史问题固化：条件依赖切换、值未变化不触发下游、旧子节点引用语义。

## 4. API 覆盖矩阵

| API/能力 | 核心断言 | 最小测试集 |
| --- | --- | --- |
| `createStore` | 显式读取追踪、写入触发、路径级响应 | 基础读写、`Object.is` 等值语义（含 `NaN` / `-0`）、根节点可选自定义比较器、对象/数组路径、父路径替换触发子路径 |
| `createObserver` + `runObserver` | 默认立即执行、lazy 行为、重跑前清理 | 立即/延迟、依赖切换、TrackingObserver 恢复、重跑清理不解绑父作用域、异常恢复 |
| `createComputed` | 惰性、缓存、值变化才触发下游 | 惰性读取、重复读取不重算、默认 `Object.is` + 可选自定义比较器、链式/菱形、循环依赖异常 |
| 作用域生命周期（`createScope`/`runWithScope`/`onDispose`/`dispose`） | 所有权正确、销毁递归正确、清理顺序正确 | 挂载与 detached、父销毁对子作用域影响、onDispose 顺序 |
| 调度（`track`/`trigger`/`syncObserver`/`batch`） | 双向依赖一致、状态传播正确、必要时才重跑 | `STALE/UNRESOLVED` 断言、祖先链同步、`trigger(computed)` 契约、异常恢复 |
| `batch` | 同步阶段合并触发 | 批内多次更新只执行一次、嵌套 batch、嵌套触发顺序与同批去重、异常下继续排空、阈值溢出时剩余队列 observer 状态归一并清队列、单错原样抛出/多错聚合抛出 |
| `untrack` | 非追踪读取不建依赖 | 部分依赖、同步边界（不跨 `await`）、异常恢复、返回值透传 |
| `peek` | 非追踪读取语法糖 | 返回当前值、不建立依赖 |
| `watch` | 监听 source 变化并回调 | 默认非 immediate、`immediate`、自定义比较器、callback 不参与依赖收集 |
| 类型守卫 | 注册识别正确 | 响应式对象 true、普通值 false、未注册结构对象 false |

## 5. 跨 API 场景（集成语义）

- 条件依赖切换：旧依赖必须被清理，不再触发。
- `UNRESOLVED` 解析：依赖值未变化时观察者不应重跑。
- 祖先链调度：从上游到下游同步顺序保持一致。
- 嵌套 observer：父子关系、level 与销毁行为一致。

## 6. 回归清单（长期保留）

- 条件依赖切换后旧依赖不再触发。
- `Computed` 值不变时下游不触发。
- 自循环/间接循环依赖错误稳定。
- 替换父对象后旧子节点引用语义保持一致。
- `batch` 异常后仍应完成当轮已入队 observer 排空，并保证调度上下文恢复正常；当命中阈值时应将剩余队列 observer 状态归一为 `SYNCED` 后清队列。

## 7. 推荐 TDD 执行顺序

1. `createStore` 基础读写与路径语义。
2. `createObserver` + `runObserver` 依赖收集与清理。
3. `createComputed` 惰性与缓存。
4. `track` / `trigger` / `syncObserver` 状态传播。
5. `batch` 与 `untrack` 调度补齐。
6. 作用域生命周期与类型守卫。
7. 最后补回归清单并固定。

## 8. 完成标准（DoD）

- P0 用例全部覆盖并稳定通过。
- 每个 API 至少包含核心路径 + 关键边界。
- 关键回归项已入库并可重复执行。
- 测试命名、断言风格、隔离性符合 `docs/test/policy/guidelines.md`。

## 9. 架构缺口驱动测试增量

状态说明：
- `待新增`：规格已定义，尚未落地到 `test/reactive.test.ts`。
- `待补强`：已有近似用例，但未达到本规格要求。

| ID | 场景 | 前置条件 | 触发动作 | 断言 | 优先级 | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| `RCT-SCHED-001` | observer 在执行中写回自身依赖时不应同步递归爆栈 | 创建 observer，回调内读取并写回同一 store（无防抖/guard） | 触发 observer 首次或后续执行 | 不出现同步递归爆栈；系统应延后同一 observer 执行或抛出明确重入错误 | P0 | 已落地 |
| `RCT-SCHED-002` | 互相触发链路存在最大深度保护 | 构造 A/B observer 互相触发更新 | 任意一次更新触发链路 | 超过阈值时抛出明确错误；剩余队列 observer 状态归一为 `SYNCED` 并清队列；关闭循环后同一链路可继续触发 | P0 | 已落地 |
| `RCT-DISP-001` | disposer 抛错时其余 disposer 仍执行 | 同一 scope 注册多个 disposer，其中一个抛错 | 调用 `dispose(scope)` | 其余 disposer 仍执行；最终抛出聚合错误（而非首错短路） | P0 | 已落地 |
| `RCT-DISP-002` | 手动销毁子作用域后不应被父作用域重复销毁 | 父 scope 下挂载子 scope，子 scope 有可计数 disposer | 先 `dispose(child)` 再 `dispose(parent)` | 子 disposer 仅执行一次；父销毁不重复触发子清理 | P0 | 已落地 |
| `RCT-EQ-001` | `NaN` 重复写入的等值语义 | store 初值为 `NaN`，存在依赖 observer | 连续写入 `NaN` | 默认 `Object.is` 语义下，第二次写入不应触发 observer | P1 | 已落地 |
| `RCT-EQ-002` | computed 比较策略（对象/`NaN`） | computed 输出对象或 `NaN`，下游 observer 订阅 | 上游多次更新到“语义等值”结果 | 下游重跑行为与比较策略一致（默认 `Object.is`，可选自定义） | P1 | 已落地 |
| `RCT-ADV-001` | `trigger(computed)` 的契约行为 | 建立 computed 及其下游 observer | 手动调用 `trigger(computed)` | 行为与文档约定一致（传播并入队，不强制立即执行） | P1 | 已落地 |
| `RCT-ORD-001` | `batch`/observer 执行期间嵌套触发下的顺序保证 | 当前 observer 在回调中触发其他 observer | 通过 `runObserver`/`trigger` 触发调度 | 当前 observer 先完整结束，再执行后续 observer；同批次不重复执行同一 observer | P1 | 已落地 |
| `RCT-ASYNC-001` | `runWithScope` / `untrack` 的同步边界 | 在异步回调中使用 `runWithScope` 或 `untrack` | `await` 前后分别注册/读取 | `await` 后不继承同步上下文；行为符合“仅同步区间生效”约定 | P1 | 已落地 |
| `RCT-INT-001` | 非注册对象伪造风险的契约边界 | 构造结构上类似 signal/computed/observer/storeNode 的未注册对象 | 调用 `isSignal` / `isObserver` 等守卫 | 未注册对象无法通过 registry 校验；守卫仅认可内核注册对象 | P0 | 已落地 |
| `RCT-INT-002` | 入口层不暴露 internal 导出 | 通过模块入口导入 reactive API | 检查导出成员集合 | internal 符号与运行时上下文变量不可见 | P0 | 已落地 |

## 10. 非目标行为（需文档化）

- 直接改写 `store()` 返回对象，不保证触发响应更新。
- 异步上下文自动传播（跨 `await` 保留 `TrackingObserver` / `ActiveScope`）不在当前支持范围。
