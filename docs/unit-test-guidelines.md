# 单元测试编写准则与最佳实践

## 目录

1. [核心原则](#1-核心原则)
2. [测试文件组织](#2-测试文件组织)
3. [测试结构设计](#3-测试结构设计)
4. [测试用例编写](#4-测试用例编写)
5. [断言最佳实践](#5-断言最佳实践)
6. [测试数据管理](#6-测试数据管理)
7. [常见反模式](#7-常见反模式)
8. [检查清单](#8-检查清单)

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

### 1.3 单一职责原则

- **每个测试只验证一个行为**
- 如果测试描述中包含 "和"、"并且"，考虑拆分
- 测试失败时应该能立即定位问题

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

### 3.1 describe 块组织原则

**按功能/行为组织，而非按数据类型：**

```typescript
// ✅ 推荐：按功能组织
describe('createStore', () => {
  describe('创建与初始化', () => { ... })
  describe('读取操作', () => { ... })
  describe('写入操作', () => { ... })
  describe('响应式订阅', () => { ... })
  describe('错误处理', () => { ... })
})

// ❌ 避免：按数据类型组织（导致测试分散）
describe('createStore', () => {
  describe('数字类型', () => { ... })
  describe('字符串类型', () => { ... })
  describe('对象类型', () => { ... })
})
```

### 3.2 推荐的 describe 层级结构

```typescript
describe('模块/类名', () => {
  describe('方法/功能名', () => {
    describe('场景/条件', () => {  // 可选层级
      test('具体行为', () => { ... })
    })
  })
})
```

**实际示例：**

```typescript
describe('createStore', () => {
  describe('初始化', () => {
    test('支持原始类型作为初始值', () => { ... })
    test('支持对象类型作为初始值', () => { ... })
    test('支持 null 和 undefined', () => { ... })
  })

  describe('读取操作', () => {
    test('调用 store() 返回当前值', () => { ... })
    test('通过属性访问器读取嵌套值', () => { ... })
  })

  describe('写入操作', () => {
    test('传入新值直接覆盖', () => { ... })
    test('传入函数执行函数式更新', () => { ... })
    test('相同值不触发更新', () => { ... })
  })

  describe('响应式订阅', () => {
    describe('当值变化时', () => {
      test('触发已注册的 observer', () => { ... })
      test('父节点更新触发子节点 observer', () => { ... })
    })
  })

  describe('错误处理', () => {
    test('无效操作抛出明确错误', () => { ... })
  })
})
```

### 3.3 嵌套深度控制

- **最大嵌套深度：3 层**
- 超过 3 层时，考虑拆分为独立的 describe 块或独立文件

---

## 4. 测试用例编写

### 4.1 测试命名规范

**格式：`[操作/条件] + [预期结果]`**

```typescript
// ✅ 好的命名 - 清晰描述行为
test('传入新值时覆盖原有值', () => { ... })
test('传入函数时执行函数式更新', () => { ... })
test('相同值不触发 observer', () => { ... })
test('访问不存在的属性返回 undefined', () => { ... })

// ❌ 差的命名 - 含糊不清
test('数字类型测试', () => { ... })
test('基本功能', () => { ... })
test('test1', () => { ... })
```

### 4.2 测试粒度控制

**合并相关的小测试：**

```typescript
// ✅ 推荐：合并相关操作
test('支持各种原始类型值', () => {
  // 数字
  const numStore = createStore(42)
  expect(numStore()).toBe(42)

  // 字符串
  const strStore = createStore('hello')
  expect(strStore()).toBe('hello')

  // 布尔值
  const boolStore = createStore(true)
  expect(boolStore()).toBe(true)

  // null 和 undefined
  const nullStore = createStore(null)
  expect(nullStore()).toBe(null)

  const undefStore = createStore(undefined)
  expect(undefStore()).toBeUndefined()
})

// ❌ 避免：过度拆分
test('数字类型', () => { ... })
test('字符串类型', () => { ... })
test('布尔类型', () => { ... })
test('null 值', () => { ... })
test('undefined 值', () => { ... })
```

### 4.3 完整的 CRUD 测试模式

对于状态管理类 API，建议在一个测试中覆盖完整生命周期：

```typescript
test('完整的 CRUD 操作流程', () => {
  // Create
  const store = createStore({ name: 'test', count: 0 })
  expect(store()).toEqual({ name: 'test', count: 0 })

  // Read
  expect(store.name()).toBe('test')
  expect(store.count()).toBe(0)

  // Update
  store.name('updated')
  expect(store.name()).toBe('updated')

  store.count((v) => v + 1)
  expect(store.count()).toBe(1)

  // Delete/Reset (如果支持)
  store({ name: '', count: 0 })
  expect(store()).toEqual({ name: '', count: 0 })
})
```

### 4.4 边界条件测试

每个功能应包含以下边界测试：

```typescript
describe('边界条件', () => {
  test('空值处理', () => {
    expect(fn(null)).toBe(expectedNullResult)
    expect(fn(undefined)).toBe(expectedUndefinedResult)
    expect(fn('')).toBe(expectedEmptyStringResult)
  })

  test('极值处理', () => {
    expect(fn(Number.MAX_SAFE_INTEGER)).toBe(expected)
    expect(fn(Number.MIN_SAFE_INTEGER)).toBe(expected)
    expect(fn(0)).toBe(expected)
    expect(fn(-0)).toBe(expected)
  })

  test('特殊类型处理', () => {
    expect(fn(NaN)).toBe(expected)
    expect(fn(Infinity)).toBe(expected)
    expect(fn(Symbol('test'))).toBe(expected)
    expect(fn(BigInt(123))).toBe(expected)
  })
})
```

---

## 5. 断言最佳实践

### 5.1 断言选择指南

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

### 5.2 断言数量控制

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

### 5.3 错误断言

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

## 7. 常见反模式

### 7.1 ❌ describe 嵌套在 test 内部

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

### 7.2 ❌ 测试间依赖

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

### 7.3 ❌ 过度 mock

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

### 7.4 ❌ 测试实现细节

```typescript
// ❌ 避免：测试内部实现
test('store 内部使用 Map 存储', () => {
  const store = createStore({})
  expect(store._internalMap).toBeInstanceOf(Map) // 测试私有实现
})

// ✅ 推荐：测试公开行为
test('store 正确存储和返回值', () => {
  const store = createStore({ key: 'value' })
  expect(store.key()).toBe('value') // 测试公开 API
})
```

### 7.5 ❌ 含糊的测试名称

```typescript
// ❌ 避免
test('it works', () => { ... })
test('test store', () => { ... })
test('功能测试', () => { ... })

// ✅ 推荐
test('传入对象时创建响应式代理', () => { ... })
test('更新嵌套属性时触发父级 observer', () => { ... })
```

---

## 8. 检查清单

### 8.1 编写测试前

- [ ] 明确要测试的功能/行为是什么
- [ ] 确定测试的边界条件和异常情况
- [ ] 规划 describe 的组织结构

### 8.2 编写测试时

- [ ] 测试名称清晰描述预期行为
- [ ] 遵循 AAA 模式（Arrange-Act-Assert）
- [ ] 每个测试只验证一个行为
- [ ] 包含必要的边界条件测试
- [ ] 断言数量适中（1-5 个）

### 8.3 编写测试后

- [ ] 测试可以独立运行
- [ ] 测试可以任意顺序运行
- [ ] 测试执行速度快（< 100ms/test）
- [ ] 测试失败时错误信息有用
- [ ] 没有遗留的 `.only` 或 `.skip`

### 8.4 代码审查时

- [ ] 测试覆盖了正常路径
- [ ] 测试覆盖了异常路径
- [ ] 测试覆盖了边界条件
- [ ] 没有测试实现细节
- [ ] 没有测试间的隐式依赖

---

## 附录：快速参考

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

### describe 组织模板

```typescript
describe('ModuleName', () => {
  // 可选：共享的 setup
  beforeEach(() => {})
  afterEach(() => {})

  describe('methodName', () => {
    test('正常情况下的预期行为', () => {})
    test('边界条件处理', () => {})
    test('错误输入的处理', () => {})
  })

  describe('另一个方法', () => {
    describe('特定条件下', () => {
      test('预期行为 1', () => {})
      test('预期行为 2', () => {})
    })
  })
})
```
