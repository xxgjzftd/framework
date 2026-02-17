# 单元测试编写准则（团队统一版）

本准则用于统一项目内单元测试写法，目标是让人类和 AI 都能稳定产出一致、可维护、可审查的测试。

## 1. 适用范围

- 适用于所有单元测试。
- 本文只定义通用规范，不绑定某个具体模块（例如 `reactive.ts`、`render.ts`）。
- 若某模块确有特殊约束，请在独立文档补充（如 `docs/test/modules/<module>.md`），不要写入本总则。

## 2. 核心原则

- 面向行为，不面向实现细节。
- 单测应小而快、可重复、彼此隔离、结果可自动判断。
- 失败信息必须能直接定位问题，不依赖人工猜测。

## 3. 单测边界与分层

- 单元测试只验证“一个单元”的行为契约（函数/类/模块）。
- 外部依赖（网络、文件系统、时间、随机数、进程环境）必须隔离。
- 遵循测试金字塔：单测数量最多、执行最快；集成与端到端测试数量更少。

## 4. 结构与命名规范

- 测试框架：`Vitest`
- 目录：`test/`
- 命名：`<module>.test.ts`
- 顶层 `describe`：被测对象名（API/模块名）。
- 二级 `describe`：按行为或场景分组（如“输入校验”“异常路径”“状态迁移”）。
- `test` 名称格式建议：`在 <前提> 下，<行为> 应 <结果>`。

示例：

```ts
describe('createUser', () => {
  describe('输入校验', () => {
    test('在 email 缺失时，应抛出参数错误', () => {})
  })
})
```

## 5. 用例设计最小集合

每个新增或变更的被测单元，至少覆盖：

1. 核心路径：合法输入 -> 预期输出/副作用。
2. 边界条件：空值、零值、极小/极大值、空集合等。
3. 异常路径：非法输入、冲突状态、错误处理分支。
4. 状态迁移：从状态 A 到 B，再到 C 的行为一致性（如适用）。
5. 回归样例：对历史 bug 建立固定回归测试（如有）。

## 6. 断言规范

- 断言“可观察结果”，避免断言内部实现细节。
- 优先精确断言：
  - `toBe`：原始值或引用相等
  - `toEqual`：结构相等
  - `toThrow`：异常路径（尽量校验关键信息）
  - `toHaveBeenCalledTimes`：副作用次数
- 避免宽松断言（如泛化 `toBeTruthy`）替代精确行为断言。
- 若一个测试失败后难以定位原因，拆分为多个小测试。

## 7. Mock 与测试替身规范

- 只 mock 外部边界，不 mock 被测核心业务逻辑。
- 一个测试只 mock 本测试真正需要的依赖。
- 每个测试用例后清理 mock 状态，防止串扰。
- 不为“提高覆盖率”而引入无意义 mock。

## 8. 异步、时间与随机性

- 异步测试必须显式 `await`，禁止依赖隐式时序。
- 禁止真实等待（如长时间 `setTimeout`），优先使用 fake timers。
- 时间相关逻辑固定系统时间；随机逻辑固定随机种子或 mock 随机源。
- 测试应可在任意机器、任意时刻重复得到相同结果。

## 9. 隔离性与并行安全

- 测试之间不得共享可变全局状态。
- 每个测试独立构造输入、环境与清理逻辑。
- 测试必须可以独立运行，也必须可在任意顺序运行。
- 新增测试默认应可并行执行（除非有明确串行理由）。

## 10. 覆盖率策略

- 覆盖率是风险信号，不是质量本身；不以“100%”作为唯一目标。
- 比起追逐行覆盖率，更关注关键分支、错误路径、边界条件是否被覆盖。
- 对高风险模块可设更高覆盖率门槛，但必须结合代码评审判断质量。

## 11. AI 参与测试的约束

AI 生成的测试必须满足：

1. 不复制被测实现逻辑到测试中“自证正确”。
2. 不修改生产代码来“适配测试”（除非需求明确要求）。
3. 每个行为都应有可读的场景名与明确断言。
4. 默认包含：核心路径 + 边界条件 + 异常路径（如存在）。
5. 与项目既定工具链保持一致（Vitest、现有目录结构）。

## 12. 评审检查清单

- [ ] 测试名称是否可直接读出行为契约？
- [ ] 是否覆盖核心、边界、异常与回归风险？
- [ ] 是否避免实现细节耦合？
- [ ] 是否消除了时间/随机/环境带来的不稳定因素？
- [ ] 是否无测试间共享状态与顺序依赖？
- [ ] mock 是否最小化且已清理？
- [ ] 失败信息是否足够定位问题？

## 13. 推荐模板（Vitest）

```ts
import { describe, expect, test, vi, afterEach } from 'vitest'
import { target } from '../src/target'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('target', () => {
  describe('核心路径', () => {
    test('在合法输入下，应返回预期结果', () => {
      // Arrange
      const input = 'x'

      // Act
      const result = target(input)

      // Assert
      expect(result).toBe('expected')
    })
  })

  describe('边界条件', () => {
    test('在空输入下，应返回默认值', () => {
      expect(target('')).toBe('default')
    })
  })

  describe('异常路径', () => {
    test('在非法输入下，应抛出可识别错误', () => {
      expect(() => target('bad')).toThrow('invalid input')
    })
  })
})
```

## 14. 参考依据（社区实践）

- Google Testing Blog: Test Sizes（隔离性、顺序无关、稳定执行）  
  https://testing.googleblog.com/2010/12/test-sizes.html
- Martin Fowler: Test Pyramid（测试分层与数量分配）  
  https://martinfowler.com/articles/practical-test-pyramid.html
- Vitest Docs: Mocking（Vitest 官方 mock 实践）  
  https://vitest.dev/guide/mocking
- Vitest Docs: Mocking Timers（时间相关测试）  
  https://vitest.dev/guide/mocking/timers
- Vitest API: `test.each` / `describe.each`（参数化测试）  
  https://vitest.dev/api/
- Testing Library: Guiding Principles（优先测试用户可观察行为）  
  https://testing-library.com/docs/guiding-principles/
- Microsoft Learn: Unit testing best practices（可重复性、覆盖率观念）  
  https://learn.microsoft.com/en-us/dotnet/core/testing/unit-testing-best-practices
- Node.js Docs: Test runner（确定性测试与可重复）  
  https://nodejs.org/api/test.html
