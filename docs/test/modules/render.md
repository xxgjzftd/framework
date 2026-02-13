# `render.ts` 单元测试规格（TDD）

本文档定义渲染模块的测试组织方式与最小覆盖要求，配合 `docs/test/policy/guidelines.md` 使用。

## 1. 文档目标与范围

- 目标：把渲染行为契约转为可执行测试，保障 DOM 更新正确性与复用策略不退化。
- 范围：`src/render.ts` 的 `insert`、属性/事件绑定、条件与列表渲染。
- 非范围：响应式内核调度细节（见 `docs/test/modules/reactive.md`）。

## 2. 测试文件组织

- 测试文件：`test/render.test.ts`
- 推荐分组顺序：
  1. 渲染入口：`insert`
  2. 绑定 API：`attr`、`prop`、`on`
  3. 控制流 API：`cond`、`repeat`
  4. 更新质量：文本/占位复用、重排、批处理联动

## 3. 用例优先级分层

### P0（必须）

- `insert` 各 `Renderable` 分支正确渲染。
- 信号更新触发局部 DOM 更新。
- `attr/prop/on` 行为契约正确。
- `repeat` 两类动态分支（Store 索引缓存、Signal key 缓存）正确。

### P1（建议）

- 嵌套信号、分支切换、数组互转、锚点插入。
- 节点复用与顺序调整质量验证。

### P2（回归强化）

- patch 优化点长期回归（文本复用、注释占位、同引用节点复用）。

## 4. API 覆盖矩阵

| API/能力 | 核心断言 | 最小测试集 |
| --- | --- | --- |
| `insert` | 全分支可渲染、更新可同步、锚点有效 | 静态值、数组/嵌套数组、信号、嵌套信号、边界空值 |
| `attr` | 布尔/空值语义正确 | 字符串设置、`true` 空属性、`false/null/undefined` 移除、信号更新 |
| `prop` | DOM property 赋值语义正确 | 静态属性、`checked` 响应式、`value` 响应式 |
| `on` | 注册与自动清理正确 | 事件可触发、`dispose` 后失效 |
| `cond` | 静态分支与响应式分支切换正确 | true/false、无 `whenFalse`、分支含信号 |
| `repeat`（静态） | 一次性映射正确 | 静态数组渲染 |
| `repeat`（StoreNode） | 索引缓存、尾部增删、项内更新正确 | 初始、添加、删除、项内属性更新、已有节点复用 |
| `repeat`（Signal+key） | key 复用、删除与重排正确 | 初始、添加复用、删除复用、顺序变化 |

## 5. 跨 API 场景（集成语义）

- `insert + cond + signal`：分支切换后内层信号更新仍正确。
- `insert + repeat + batch`：批处理后 DOM 一次收敛到最终状态。
- 多次 `insert` 到同一父节点：动态区块相互独立、不串扰。
- 锚点与动态区块并存：更新不破坏锚点定位语义。

## 6. 回归清单（长期保留）

- 文本节点更新复用同一节点。
- `null -> string -> null` 占位复用稳定。
- 相同 DOM 引用在更新后继续复用。
- 列表删除/重排中的 key 复用不退化。
- Store 列表项内属性更新不重建整表。

## 7. 推荐 TDD 执行顺序

1. `insert` 静态分支。
2. `insert` 信号分支与嵌套信号。
3. `attr`、`prop`、`on`。
4. `cond` 分支切换。
5. `repeat` 静态 -> StoreNode -> Signal+key。
6. patch 复用与重排回归。
7. `batch` 联动与跨 API 场景收尾。

## 8. 完成标准（DoD）

- P0 用例全部覆盖并稳定通过。
- 关键 DOM 复用场景有显式引用断言（`toBe`）。
- 列表两种动态策略均有独立回归集。
- 测试命名、断言风格、隔离性符合 `docs/test/policy/guidelines.md`。