# 单元测试编写准则与最佳实践

## 目录

1. [核心原则](#1-核心原则)
2. [测试文件组织](#2-测试文件组织)
3. [测试结构设计](#3-测试结构设计)
4. [测试用例编写](#4-测试用例编写)
5. [契约型测试 vs 穷举型测试](#5-契约型测试-vs-穷举型测试)
6. [断言最佳实践](#6-断言最佳实践)
7. [失败路径与边界测试](#7-失败路径与边界测试)
8. [单元测试 vs 集成测试](#8-单元测试-vs-集成测试)
9. [常见反模式](#9-常见反模式)
10. [检查清单](#10-检查清单)

---

## 1. 核心原则

### 1.1 FIRST 原则

| 原则                         | 说明                         | 示例                           |
| ---------------------------- | ---------------------------- | ------------------------------ |
| **F**ast (快速)              | 测试应该快速执行，毫秒级完成 | 避免真实网络请求、文件 I/O     |
| **I**ndependent (独立)       | 测试之间互不依赖，可独立运行 | 不依赖其他测试的执行顺序或结果 |
| **R**epeatable (可重复)      | 任何环境下多次运行结果一致   | 不依赖外部状态、时间、随机数   |
| **S**elf-validating (自验证) | 测试结果明确为通过或失败     | 使用断言，而非手动检查输出     |
| **T**imely (及时)            | 与生产代码同步编写           | TDD 或功能完成后立即补充测试   |

### 1.2 AAA 模式 (Arrange-Act-Assert)

每个测试用例应遵循三段式结构：

```typescript
test('用户登录成功后返回 token', () => {
  // Arrange - 准备测试数据和环境
  const credentials = { username: 'test', password: '123456' }
  const authService = new AuthService()

  // Act - 执行被测试的行为
  const result = authService.login(credentials)

  // Assert - 验证结果
  expect(result.token).toBeDefined()
  expect(result.token).toMatch(
    /^[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+$/,
  )
})
```

### 1.3 单一职责原则（One Test = One Behavior）

- **每个测试只验证一个语义行为**
- 如果测试描述中包含 "和"、"并且"，必须拆分
- 测试失败时应该能立即定位问题
- 一个测试中的多个断言应验证同一行为的不同方面

```typescript
// ❌ 错误：一个测试验证多个语义
test('普通对象 - 创建、读取、写入', () => {
  const store = createStore({ a: 1, b: 2 })
  expect(store()).toBe(data) // 语义1: getter
  store.a(100) // 语义2: 子节点 setter
  expect(store.a()).toBe(100) // 语义3: 子节点 getter
  store({ a: 999 }) // 语义4: 父节点整体覆盖
  expect(store.a()).toBe(999) // 语义5: 覆盖后子节点同步
})
// 问题：失败时无法定位是 proxy、patch 还是 trigger 出问题

// ✅ 正确：每个测试验证一个语义
test('getter 返回当前值', () => {
  const store = createStore({ a: 1 })
  expect(store()).toEqual({ a: 1 })
})

test('setter 更新值', () => {
  const store = createStore({ a: 1 })
  store({ a: 2 })
  expect(store()).toEqual({ a: 2 })
})

test('子节点 setter 更新对应属性', () => {
  const store = createStore({ a: 1 })
  store.a(100)
  expect(store.a()).toBe(100)
})
```

### 1.4 契约锁定原则

单元测试的核心目标是：

> **锁定设计契约，而不是证明系统能跑**

高质量测试的终极目标：

> **未来大规模重构实现时，测试一行不改，全绿。**

这意味着：

- 测试的是**行为契约**，不是**实现细节**
- 测试应该从**使用者视角**编写，不是**实现者视角**
- 内部实现变化时，只要 API 契约不变，测试就不应该失败

---

## 2. 测试文件组织

### 2.1 目录结构

```
project/
├── src/
│   ├── reactive/
│   │   ├── store.ts
│   │   └── observer.ts
│   └── utils/
│       └── helpers.ts
└── test/                    # 测试文件独立目录
    ├── reactive/            # 镜像源码结构
    │   ├── store.test.ts
    │   └── observer.test.ts
    └── utils/
        └── helpers.test.ts
```

### 2.2 文件命名规范

| 类型       | 命名模式                        | 示例                       |
| ---------- | ------------------------------- | -------------------------- |
| 单元测试   | `{source}.test.ts`              | `store.test.ts`            |
| 集成测试   | `{feature}.integration.test.ts` | `auth.integration.test.ts` |
| 端到端测试 | `{flow}.e2e.test.ts`            | `checkout.e2e.test.ts`     |

---

## 3. 测试结构设计

### 3.1 核心原则：按语义契约组织，而非按数据类型

**这是测试组织最重要的原则。**

按数据类型组织是一个**典型的反模式**：

```typescript
// ❌ 反模式：按数据类型组织
describe('createStore', () => {
  describe('基础数据类型测试', () => { ... })
  describe('对象类型测试', () => { ... })
  describe('数组类型测试', () => { ... })
  describe('特殊类型测试', () => { ... })
})
```

**为什么这是错误的？**

| 问题           | 说明                                                     |
| -------------- | -------------------------------------------------------- |
| **语义重复**   | 同一个行为（如 getter/setter）在多个 describe 里重复测试 |
| **维护成本高** | 修改一个语义需要改动多个 describe                        |
| **定位困难**   | 失败时无法快速定位是哪个契约坏了                         |
| **测试膨胀**   | 新增类型就要新增 describe，无限膨胀                      |

**正确做法：按语义契约组织**

```typescript
// ✅ 正确：按语义契约组织
describe('createStore', () => {
  describe('核心契约', () => {
    test('getter 返回当前值', () => { ... })
    test('setter 更新值', () => { ... })
    test('函数式更新', () => { ... })
    test('相同值不触发更新', () => { ... })
  })

  describe('原子值语义', () => {
    // 非 plain object 的值原样透传，不做代理
    test.each([Symbol('x'), 1n, new Date(), /abc/, () => 1])(
      '原子值 %p 原样存储',
      (value) => {
        const store = createStore(value)
        expect(store()).toBe(value)
      }
    )
  })

  describe('代理值语义', () => {
    test('plain object 创建子 store', () => { ... })
    test('数组创建索引 store', () => { ... })
  })

  describe('结构响应性', () => {
    test('更新父节点触发子节点 observer', () => { ... })
    test('更新子节点同步到父节点快照', () => { ... })
    test('替换子树使旧子节点失效', () => { ... })
  })

  describe('Observer 调度', () => {
    test('observer 初始执行一次', () => { ... })
    test('相同值不触发重新执行', () => { ... })
  })
})
```

### 3.2 describe 命名：语义导向，而非实现导向

```typescript
// ❌ 实现导向（站在内部实现视角）
describe('子节点管理测试', () => {
  test('惰性创建子节点', () => {
    expect(store[CHILDREN]).toBeUndefined() // 泄漏实现细节
    store.x()
    expect(store[CHILDREN]).toBeDefined() // 内部字段暴露
  })
})
// 问题：哪天不用 CHILDREN 字段了，API 没变，测试全挂

// ✅ 语义导向（站在使用者视角）
describe('子 store 缓存', () => {
  test('相同 key 返回相同 store 实例', () => {
    const store = createStore({ key: 'value' })
    const first = store.key
    const second = store.key
    expect(first).toBe(second) // 只测试可观察行为
  })
})
```

**黄金原则：**

> 测试应该站在**使用者语义视角**，而不是**内部实现视角**

### 3.3 推荐的 describe 层级结构

```typescript
describe('模块/类名', () => {
  describe('语义契约分组', () => {
    test('具体契约行为', () => { ... })
  })
})
```

**框架内核测试的理想结构示例：**

```typescript
describe('createStore', () => {
  // 1. 核心契约
  describe('核心契约 (Core Contract)', () => {
    test('getter 返回当前值', () => { ... })
    test('setter 更新值', () => { ... })
    test('函数式 setter 接收旧值返回新值', () => { ... })
    test('相同值不触发更新', () => { ... })
  })

  // 2. 值类型语义
  describe('原子值语义 (Atomic Values)', () => {
    // 使用 test.each 合并同类语义
    test.each([...])
  })

  describe('可代理值语义 (Proxyable Values)', () => {
    test('plain object 创建子 store', () => { ... })
    test('数组创建索引 store', () => { ... })
  })

  // 3. 响应性语义
  describe('结构响应性 (Structural Reactivity)', () => {
    test('更新父节点触发子节点 observer', () => { ... })
    test('更新子节点同步到父节点快照', () => { ... })
    test('替换子树使旧子节点失效', () => { ... })
  })

  // 4. Observer 系统
  describe('Observer 调度 (Observer Scheduling)', () => {
    test('observer 初始执行一次', () => { ... })
    test('相同值不触发重新执行', () => { ... })
    test('批量更新合并', () => { ... })
  })

  // 5. 边界与失败路径
  describe('边界条件', () => { ... })
  describe('失败路径', () => { ... })
})
```

### 3.4 嵌套深度控制

- **最大嵌套深度：3 层**
- 超过 3 层时，考虑拆分为独立的 describe 块或独立文件

---

## 4. 测试用例编写

### 4.1 测试命名规范

**格式：`[操作/条件] + [预期结果]`**

```typescript
// ✅ 好的命名 - 清晰描述契约行为
test('getter 返回当前值', () => { ... })
test('setter 更新值并触发 observer', () => { ... })
test('相同值不触发 observer', () => { ... })
test('替换父对象后旧子 store 失效', () => { ... })

// ❌ 差的命名 - 含糊或面向实现
test('数字类型测试', () => { ... })      // 面向类型
test('惰性创建子节点', () => { ... })    // 面向实现
test('基本功能', () => { ... })          // 过于模糊
test('test1', () => { ... })             // 无意义
```

### 4.2 测试粒度：One Test = One Behavior

**这是单元测试最重要的原则之一。**

```typescript
// ❌ 错误：一个测试干太多事（5 个语义）
test('普通对象 - 创建、读取、写入', () => {
  const data = { a: 1, b: 2 }
  const store = createStore(data)

  expect(store()).toBe(data) // 语义1: 整体 getter
  store.a(100) // 语义2: 子节点 setter
  expect(store.a()).toBe(100) // 语义3: 子节点 getter
  expect(store.b()).toBe(2) // 语义4: 其他子节点不受影响
  store({ a: 999, b: 888 }) // 语义5: 父节点整体覆盖
  expect(store.a()).toBe(999) // 语义6: 覆盖后同步
})
// 后果：失败时不知道是哪条语义坏了，无法定位是 proxy、patch 还是 trigger 出问题

// ✅ 正确：每个测试验证一个语义契约
test('getter 返回初始值', () => {
  const store = createStore({ a: 1 })
  expect(store()).toEqual({ a: 1 })
})

test('子节点 getter 返回对应属性值', () => {
  const store = createStore({ a: 1, b: 2 })
  expect(store.a()).toBe(1)
  expect(store.b()).toBe(2)
})

test('子节点 setter 只更新对应属性', () => {
  const store = createStore({ a: 1, b: 2 })
  store.a(100)
  expect(store.a()).toBe(100)
  expect(store.b()).toBe(2) // 其他属性不变
})

test('父节点整体覆盖后子节点同步更新', () => {
  const store = createStore({ a: 1 })
  store({ a: 999 })
  expect(store.a()).toBe(999)
})
```

### 4.3 何时可以合并测试

**合并条件：测试的是同一个语义契约的不同输入**

```typescript
// ✅ 可以合并：同一语义的不同输入
test('getter 支持各种原始类型', () => {
  expect(createStore(42)()).toBe(42)
  expect(createStore('hello')()).toBe('hello')
  expect(createStore(true)()).toBe(true)
  expect(createStore(null)()).toBe(null)
})

// ✅ 更好的方式：使用 test.each
test.each([42, 'hello', true, null, undefined])(
  'getter 返回原始值 %p',
  (value) => {
    const store = createStore(value)
    expect(store()).toBe(value)
  },
)
```

**不能合并：不同的语义契约**

```typescript
// ❌ 不能合并：这是不同的语义
test('getter 和 setter 和函数式更新', () => {
  // 这是三个不同的契约，应该拆分
})
```

---

## 5. 契约型测试 vs 穷举型测试

### 5.1 什么是穷举型测试（反模式）

穷举型测试是指：**为每种输入类型写一个独立的测试**

```typescript
// ❌ 穷举型测试（类型枚举测试）
test('Symbol 值支持', () => {
  const sym = Symbol('test')
  const store = createStore(sym)
  expect(store()).toBe(sym)
})

test('BigInt 值支持', () => {
  const bigInt = 123n
  const store = createStore(bigInt)
  expect(store()).toBe(bigInt)
})

test('Date 对象支持', () => {
  const date = new Date()
  const store = createStore(date)
  expect(store()).toBe(date)
})

test('RegExp 对象支持', () => {
  const regex = /test/
  const store = createStore(regex)
  expect(store()).toBe(regex)
})
```

**问题：**

- 这 4 个测试本质上测试的是**同一个契约**
- 新增类型就要新增测试
- 语义分散，难以理解真正的设计意图

### 5.2 什么是契约型测试（推荐）

契约型测试是指：**识别并测试底层的语义契约**

上面 4 个测试的真正契约是：

> **任何类型的值都会被包装为 StoreNode 代理，但值本身原样存储，调用时返回原值**

```typescript
// ✅ 契约型测试
describe('值存储语义', () => {
  test.each([
    ['Symbol', Symbol('x')],
    ['BigInt', 1n],
    ['Date', new Date()],
    ['RegExp', /abc/],
    ['Function', () => 1],
  ])('%s 类型原样存储，调用时返回原值', (_, value) => {
    const store = createStore(value)
    expect(store()).toBe(value)
  })
})
```

**优势：**

| 方面       | 穷举型     | 契约型     |
| ---------- | ---------- | ---------- |
| 语义集中度 | 分散       | 集中       |
| 新增类型   | 新增测试   | 加一行数据 |
| 失败定位   | 某类型挂了 | 某契约坏了 |
| 维护成本   | O(n)       | O(1)       |

### 5.3 如何识别契约

问自己这个问题：

> **这些测试在验证什么共同的行为规则？**

常见的契约模式：

```typescript
// 契约：相同值不触发更新
describe('相等性契约', () => {
  test.each([1, 'a', null, undefined])(
    '相同的 %p 值不触发更新',
    (value) => { ... }
  )
})

// 契约：可代理值创建子 store
describe('代理契约', () => {
  test('plain object 创建子 store', () => { ... })
  test('数组创建索引 store', () => { ... })
})

// 契约：原子值透传
describe('原子值契约', () => {
  test.each([Symbol(), 1n, new Date(), /x/, () => 1])(
    '原子值 %p 不创建子 store',
    (value) => { ... }
  )
})
```

---

## 6. 断言最佳实践

### 6.1 断言选择指南

| 场景              | 推荐断言                            | 说明                    |
| ----------------- | ----------------------------------- | ----------------------- |
| 原始值相等        | `toBe()`                            | 使用 `Object.is()` 比较 |
| 对象/数组内容相等 | `toEqual()`                         | 深度比较                |
| 引用相等          | `toBe()`                            | 验证是同一对象          |
| 包含检查          | `toContain()` / `toContainEqual()`  | 数组/字符串包含         |
| 近似相等          | `toBeCloseTo()`                     | 浮点数比较              |
| 类型检查          | `toBeInstanceOf()`                  | 检查构造函数            |
| 真值/假值         | `toBeTruthy()` / `toBeFalsy()`      | 布尔上下文判断          |
| 定义检查          | `toBeDefined()` / `toBeUndefined()` | 存在性检查              |
| 异常检查          | `toThrow()` / `toThrowError()`      | 错误捕获                |

### 6.2 断言数量控制

- **每个测试建议 1-5 个断言**
- 多个断言应验证同一行为的不同方面
- 断言过多时考虑拆分测试

```typescript
// ✅ 合理的多断言 - 验证同一行为的不同方面
test('函数式更新正确执行', () => {
  const store = createStore(10)
  store((v) => v * 2)

  expect(store()).toBe(20) // 验证结果值
  expect(typeof store()).toBe('number') // 验证类型保持
})

// ❌ 不合理的多断言 - 验证不相关的行为
test('store 功能测试', () => {
  const store = createStore(1)
  expect(store()).toBe(1) // 初始化
  store(2)
  expect(store()).toBe(2) // 写入
  // ... 10 个其他断言
})
```

### 6.3 错误断言

```typescript
// 断言抛出特定错误
test('无效输入抛出 TypeError', () => {
  expect(() => createStore(/* invalid */)).toThrow(TypeError)
})

// 断言错误消息
test('错误消息包含有用信息', () => {
  expect(() => invalidOperation()).toThrow(/expected .+ but got/)
})

// 断言异步错误
test('异步操作失败时 reject', async () => {
  await expect(asyncFn()).rejects.toThrow('Network error')
})
```

---

## 6. 测试数据管理

### 6.1 测试数据原则

1. **最小化原则**：只包含测试必需的数据
2. **可读性原则**：数据含义清晰，避免魔法值
3. **隔离性原则**：测试间不共享可变数据

### 6.2 测试数据组织

```typescript
// ✅ 推荐：在测试内部定义数据
test('嵌套对象的深层访问', () => {
  const data = { level1: { level2: { value: 'target' } } }
  const store = createStore(data)
  expect(store.level1.level2.value()).toBe('target')
})

// ✅ 推荐：使用工厂函数创建测试数据
const createTestUser = (overrides = {}) => ({
  id: 1,
  name: 'Test User',
  email: 'test@example.com',
  ...overrides,
})

test('用户更新', () => {
  const user = createTestUser({ name: 'Custom Name' })
  // ...
})
```

### 6.3 Setup 和 Teardown

```typescript
describe('需要共享 setup 的测试组', () => {
  let store: ReturnType<typeof createStore>

  beforeEach(() => {
    // 每个测试前重新创建，确保隔离
    store = createStore({ count: 0 })
  })

  afterEach(() => {
    // 清理副作用（如果有）
  })

  test('测试 1', () => { ... })
  test('测试 2', () => { ... })
})
```

---

## 7. 失败路径与边界测试

### 7.1 为什么失败路径测试至关重要

大多数测试只覆盖 **happy path**（正常路径），这是一个严重的遗漏。

对于响应式系统等框架实现，**失败路径测试是最致命的缺失**。

### 7.2 必须测试的失败场景

```typescript
describe('失败路径', () => {
  // 1. 替换后的引用失效
  test('替换父对象后旧子 store 的行为', () => {
    const store = createStore({ a: 1 })
    const oldA = store.a
    store({}) // 替换整个对象
    // oldA 还活着吗？行为是什么？
  })

  // 2. 嵌套替换后的失效引用
  test('替换嵌套对象后旧子 store 的 observer', () => {
    const store = createStore({ obj: { bar: 1 } })
    const barStore = store.obj.bar
    let observerCalled = false
    createObserver(() => {
      barStore()
      observerCalled = true
    })
    observerCalled = false
    store.obj({}) // bar observer 会不会泄漏？
  })

  // 3. 同时写父子节点的冲突
  test('同时更新父子节点时的行为', () => {
    const store = createStore({ a: 1 })
    // 会发生什么？
  })

  // 4. 循环引用
  test('循环引用对象的处理', () => {
    const obj: any = { a: 1 }
    obj.self = obj
    // createStore(obj) 会怎样？
  })
})
```

### 7.3 边界条件清单

每个功能应包含以下边界测试：

```typescript
describe('边界条件', () => {
  // 空值
  test('null 值处理', () => { ... })
  test('undefined 值处理', () => { ... })
  test('空字符串处理', () => { ... })
  test('空对象处理', () => { ... })
  test('空数组处理', () => { ... })

  // 极值
  test('Number.MAX_SAFE_INTEGER', () => { ... })
  test('深层嵌套对象', () => { ... })
  test('大数组', () => { ... })

  // 特殊情况
  test('NaN 值处理', () => { ... })
  test('Infinity 值处理', () => { ... })
  test('-0 值处理', () => { ... })
})
```

---

## 8. 单元测试 vs 集成测试

### 8.1 问题：把集成测试当单元测试写

如果所有测试都是这样的：

```typescript
const store = createStore(...)
// 测试整个系统
```

那你在写的是**系统级集成测试**，不是单元测试。

**后果：**

- 回归定位困难
- 任何一个模块改动 → 一堆测试挂
- 无法精确锁定是哪层逻辑坏了

### 8.2 单元测试应该测什么

| 测试层级       | 目标                | 粒度         |
| -------------- | ------------------- | ------------ |
| **单元测试**   | 单个函数/方法的契约 | 最小可测单元 |
| **集成测试**   | 多个模块协作        | 子系统       |
| **端到端测试** | 整个系统流程        | 完整用户流程 |

### 8.3 如何拆分

对于 `createStore` 这样的复杂系统，理想情况下应该：

```typescript
// 1. 底层模块的单元测试（如果可独立测试）
describe('Signal', () => {
  test('get 返回当前值', () => { ... })
  test('set 更新值', () => { ... })
})

describe('Observer', () => {
  test('依赖收集', () => { ... })
  test('触发执行', () => { ... })
})

// 2. createStore 作为集成测试
describe('createStore (integration)', () => {
  test('完整的读写流程', () => { ... })
})
```

如果底层模块无法独立测试，至少要按**语义契约**清晰分组，而不是混在一起。

---

## 9. 常见反模式

### 9.1 ❌ 按数据类型组织测试（最常见的反模式）

```typescript
// ❌ 错误：按数据类型组织
describe('createStore', () => {
  describe('基础数据类型测试', () => { ... })
  describe('对象类型测试', () => { ... })
  describe('数组类型测试', () => { ... })
  describe('特殊类型测试', () => { ... })
})
// 问题：同一个语义（如 getter）被分散到多个 describe 里测试

// ✅ 正确：按语义契约组织
describe('createStore', () => {
  describe('核心契约', () => { ... })
  describe('原子值语义', () => { ... })
  describe('代理值语义', () => { ... })
  describe('结构响应性', () => { ... })
})
```

### 9.2 ❌ 类型穷举测试

```typescript
// ❌ 错误：每种类型写一个 test
test('Symbol 值支持', () => { ... })
test('BigInt 值支持', () => { ... })
test('Date 对象支持', () => { ... })
test('RegExp 对象支持', () => { ... })

// ✅ 正确：识别共同契约，用 test.each
test.each([Symbol('x'), 1n, new Date(), /x/])(
  '原子值 %p 原样存储',
  (value) => { ... }
)
```

### 9.3 ❌ 测试实现细节（白盒泄漏）

```typescript
// ❌ 错误：测试内部实现字段
test('惰性创建子节点', () => {
  const store = createStore({ x: 10 })
  expect(store[CHILDREN]).toBeUndefined() // 内部字段！
  store.x()
  expect(store[CHILDREN]).toBeDefined() // 内部字段！
})
// 问题：重构内部实现时，API 没变，测试全挂

// ✅ 正确：只测试可观察行为
test('相同 key 返回相同 store 实例', () => {
  const store = createStore({ key: 'value' })
  expect(store.key).toBe(store.key) // 只测公开行为
})
```

### 9.4 ❌ describe 嵌套在 test 内部

```typescript
// ❌ 错误：会导致运行时错误
test('某功能测试', () => {
  describe('子场景', () => {  // 错误！
    test('子测试', () => { ... })
  })
})

// ✅ 正确：describe 只能嵌套在 describe 内
describe('某功能', () => {
  describe('子场景', () => {
    test('具体测试', () => { ... })
  })
})
```

### 9.5 ❌ 测试间依赖

```typescript
// ❌ 错误：测试依赖执行顺序
let sharedState = 0

test('测试 1 - 初始化', () => {
  sharedState = 10
  expect(sharedState).toBe(10)
})

test('测试 2 - 依赖测试 1', () => {
  expect(sharedState).toBe(10) // 依赖测试 1 先执行
})

// ✅ 正确：每个测试独立
test('测试 1', () => {
  const state = 10
  expect(state).toBe(10)
})

test('测试 2', () => {
  const state = 10 // 独立初始化
  expect(state).toBe(10)
})
```

### 9.6 ❌ 过度 mock

```typescript
// ❌ 避免：mock 过多导致测试失去意义
test('计算总价', () => {
  const mockGetPrice = jest.fn().mockReturnValue(100)
  const mockGetQuantity = jest.fn().mockReturnValue(2)
  const mockCalculate = jest.fn().mockReturnValue(200)

  // 这个测试什么都没验证
  expect(mockCalculate()).toBe(200)
})

// ✅ 推荐：只 mock 必要的外部依赖
test('计算总价', () => {
  const items = [
    { price: 100, quantity: 2 },
    { price: 50, quantity: 1 },
  ]

  expect(calculateTotal(items)).toBe(250)
})
```

### 9.7 ❌ 含糊的测试名称

```typescript
// ❌ 避免
test('it works', () => { ... })
test('test store', () => { ... })
test('功能测试', () => { ... })

// ✅ 推荐
test('getter 返回当前值', () => { ... })
test('更新父节点触发子节点 observer', () => { ... })
```

### 9.8 ❌ 只测 Happy Path

```typescript
// ❌ 错误：只测正常情况
test('setter 更新值', () => {
  const store = createStore(1)
  store(2)
  expect(store()).toBe(2)
})
// 缺失：失败路径、边界条件、异常情况

// ✅ 正确：包含失败路径
describe('setter', () => {
  test('更新为新值', () => { ... })
  test('更新为 null', () => { ... })
  test('更新为 undefined', () => { ... })
  test('更新为相同值不触发', () => { ... })
})
```

---

## 10. 检查清单

### 10.1 编写测试前

- [ ] 识别要测试的**语义契约**是什么
- [ ] 确定测试的边界条件和失败路径
- [ ] 规划 describe 的组织结构（按契约，不是按类型）
- [ ] 确认是单元测试还是集成测试

### 10.2 编写测试时

- [ ] **One Test = One Behavior**（每个测试只验证一个语义）
- [ ] 测试名称清晰描述契约行为
- [ ] 遵循 AAA 模式（Arrange-Act-Assert）
- [ ] 使用 `test.each` 合并同类语义测试
- [ ] 断言数量适中（1-5 个，验证同一行为的不同方面）
- [ ] 只测试公开 API，不测试内部实现

### 10.3 编写测试后

- [ ] 测试按语义契约组织，而非按数据类型
- [ ] 包含失败路径测试
- [ ] 包含边界条件测试
- [ ] 测试可以独立运行
- [ ] 测试可以任意顺序运行
- [ ] 测试执行速度快（< 100ms/test）
- [ ] 没有遗留的 `.only` 或 `.skip`

### 10.4 代码审查时

- [ ] 测试按语义契约组织
- [ ] 没有语义重复（同一行为在多处测试）
- [ ] 没有类型穷举（应该用 test.each）
- [ ] 没有测试实现细节
- [ ] 没有测试间的隐式依赖
- [ ] 覆盖了正常路径
- [ ] 覆盖了失败路径
- [ ] 覆盖了边界条件

---

## 附录 B：问题诊断表

| 问题                | 症状                         | 后果                   | 解决方案        |
| ------------------- | ---------------------------- | ---------------------- | --------------- |
| **语义重复**        | 同一行为在多个 describe 测试 | 维护成本指数级增长     | 按契约重组      |
| **类型穷举**        | 每种类型一个 test            | 测试膨胀，新类型新测试 | 用 test.each    |
| **粒度过粗**        | 一个 test 多个语义           | 失败难定位             | 拆分为多个 test |
| **实现泄漏**        | 测试内部字段/方法            | 重构时测试挂           | 只测公开 API    |
| **只有 Happy Path** | 缺少失败/边界测试            | 容易埋雷               | 补充失败路径    |
| **集成当单元**      | 所有测试都测整个系统         | 无法模块回归           | 按模块拆分      |

---

## 附录 C：快速参考

### 常用断言速查

```typescript
// 相等性
expect(a).toBe(b) // 严格相等 (===)
expect(a).toEqual(b) // 深度相等
expect(a).toStrictEqual(b) // 严格深度相等（包含 undefined 属性）

// 真值性
expect(a).toBeTruthy() // 真值
expect(a).toBeFalsy() // 假值
expect(a).toBeNull() // null
expect(a).toBeUndefined() // undefined
expect(a).toBeDefined() // 非 undefined

// 数值
expect(a).toBeGreaterThan(b)
expect(a).toBeLessThan(b)
expect(a).toBeCloseTo(b, n) // 浮点数近似

// 字符串
expect(str).toMatch(/regex/)
expect(str).toContain('sub')

// 数组
expect(arr).toContain(item)
expect(arr).toHaveLength(n)

// 对象
expect(obj).toHaveProperty('key')
expect(obj).toHaveProperty('key', value)

// 异常
expect(fn).toThrow()
expect(fn).toThrow(Error)
expect(fn).toThrow('message')

// 异步
await expect(promise).resolves.toBe(value)
await expect(promise).rejects.toThrow()
```

### describe 组织模板（按语义契约）

```typescript
describe('ModuleName', () => {
  // 1. 核心契约
  describe('核心契约', () => {
    test('契约行为 1', () => { })
    test('契约行为 2', () => { })
  })

  // 2. 值类型语义
  describe('原子值语义', () => {
    test.each([...])('原子值 %p 的行为', (value) => { })
  })

  describe('代理值语义', () => {
    test('plain object 行为', () => { })
    test('数组行为', () => { })
  })

  // 3. 响应性语义
  describe('结构响应性', () => {
    test('父子同步', () => { })
    test('引用失效', () => { })
  })

  // 4. 边界与失败
  describe('边界条件', () => {
    test('空值处理', () => { })
    test('极值处理', () => { })
  })

  describe('失败路径', () => {
    test('引用失效后的行为', () => { })
    test('冲突写入的行为', () => { })
  })
})
```

### 契约识别口诀

> 看到多个类型测同一行为 → 合并为 test.each
> 看到一个 test 多个语义 → 拆分为多个 test
> 看到内部字段出现 → 改为测公开 API
> 看到按类型分组 → 改为按契约分组
