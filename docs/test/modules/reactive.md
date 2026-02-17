# `reactive.ts` 单元测试规格（TDD）

## 1. 范围与非范围
- 范围：`src/reactive.ts` 的状态、派生、副作用、调度、生命周期和类型守卫行为。
- 非范围：DOM 渲染行为（见 `docs/test/modules/render.md`）。
- 术语说明：`Signal`、`StoreNode`、`Observer`、`Computed`、`Scope` 与状态机定义以 `docs/architecture/modules/reactive.md` 为准，本文件不重复定义。

## 2. 用例组织（对齐 `test/reactive.test.ts`）
- 按导出能力分组：`createStore`、`createComputed`、`createObserver`、`runObserver`、`createScope`、`runWithScope`、`onDispose`、`dispose`、`track`、`trigger`、`syncObserver`、`batch`、`untrack`、`peek`、`watch`、类型守卫组。
- 每组保持四类子场景：核心路径、边界条件、异常路径、回归用例（按需启用）。
- 断言要求：
  - 可观察结果优先（值变化、调用次数、状态变化、错误语义）。
  - 调度相关用例应显式断言 `ObserverState`（`SYNCED/STALE/UNRESOLVED`）关键状态。

## 3. API 最小覆盖矩阵（精简版）
| API/能力 | 最小覆盖义务 |
| --- | --- |
| `createStore` | 根/子路径读写、函数式 setter、默认 `Object.is`、根 `equals`、替换父对象后的路径行为。 |
| `createComputed` | 惰性求值、缓存命中、链式/菱形依赖、循环依赖错误、`equals` 语义。 |
| `createObserver` | 立即/延迟执行、依赖收集与切换、重跑前清理、异常透传。 |
| `runObserver` | 手动执行 lazy observer、重建依赖、异常与恢复。 |
| `createScope` | 作用域父子关系、detached 语义、层级一致性。 |
| `runWithScope` | 指定作用域执行、上下文恢复、同步边界语义。 |
| `onDispose` | 仅在活动作用域注册、执行时机与顺序正确。 |
| `dispose` | 递归销毁、依赖解绑、disposer 全执行与聚合错误。 |
| `track` | 显式追踪建立订阅关系，父路径联动追踪正确。 |
| `trigger` | `STALE/UNRESOLVED` 传播、observer 入队与执行语义、无订阅场景稳定。 |
| `syncObserver` | 祖先链同步、必要重跑、上游未变化时不重跑。 |
| `batch` | 同批去重、嵌套 batch、错误聚合、迭代上限保护与恢复。 |
| `untrack` | 非追踪读取、部分追踪共存、异常后追踪恢复。 |
| `peek` | 非追踪读取语义等价于“只读当前值”。 |
| `watch` | 默认/`immediate` 行为、`equals` 语义、callback 不参与依赖收集。 |
| `isSignal`/`isComputed`/`isObserver`/`isStoreNode` | 内核注册对象识别正确，非注册伪造对象拒绝。 |
| `ObserverState` | 在调度相关测试中覆盖状态流转断言。 |
| 核心类型契约 | 通过公开 API 行为与类型守卫间接覆盖；如需新增静态约束，补充类型测试文件。 |

## 4. 跨 API 场景
- 条件依赖切换：依赖切换后旧分支不再触发（`createObserver`/`createComputed`/`track`/`trigger` 协同）。
- `UNRESOLVED` 收敛：上游 computed 未变化时下游 observer 不重跑（`trigger`/`syncObserver` 协同）。
- 批处理与触发协同：同批次多源更新、链式触发与去重行为稳定（`batch`/`trigger` 协同）。
- 生命周期与调度协同：销毁后不再触发，异常后系统可继续运行（`dispose`/`batch` 协同）。
- 同步边界协同：`runWithScope` 与 `untrack` 仅在同步区间生效。

## 5. 回归清单
- 条件依赖切换后，旧依赖不再触发。
- computed 结果语义不变时，下游不重跑。
- 自循环/间接循环 computed 抛出稳定错误。
- 观察者互相触发超过阈值时可终止并恢复后续可用性。
- 替换父对象后，旧子节点引用语义保持一致。
- disposer 抛错不应阻断同作用域其余清理项执行。

## 6. 完成标准（DoD）
- 本文矩阵中的每个 API/能力在 `test/reactive.test.ts` 有可追踪用例。
- 测试命名、断言、隔离性符合 `docs/test/policy/guidelines.md`。
- 跨 API 场景与回归清单均有对应测试保护。
- 新增行为先更新本规格，再新增或修改测试用例。
