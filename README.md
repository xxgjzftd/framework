# 响应式系统

本系统提供了一套细粒度的响应式能力，允许你创建可观察的状态，并在状态变更时自动更新相关的副作用（Effect）和计算属性（Computed）。

## 核心概念

### `createStore`

`createStore` 是创建响应式状态的入口。你可以用任何 JavaScript 值来创建 `Store`。

```typescript
import { createStore } from './src/reactive'

// 创建一个基础类型的 store
const count = createStore(0)

// 创建一个对象类型的 store
const user = createStore({ name: 'John', age: 30 })
```

#### 读取状态

`Store` 本身是一个函数。不带参数调用它，即可读取其值。如果在 `effect` 或 `computed` 中读取，系统会自动收集依赖。

```typescript
// 读取基础类型
console.log(count()) // 0

// 读取对象
console.log(user()) // { name: 'John', age: 30 }

// 读取嵌套属性
console.log(user.name()) // 'John'
```

#### 写入状态

向 `Store` 函数传入一个新值即可更新状态。你也可以传入一个函数，它会接收旧值并返回新值。

```typescript
// 更新基础类型
count(1)
count((c) => c + 1) // c 是当前值
console.log(count()) // 2

// 更新嵌套属性
user.age(31)
user.name('Jane')
console.log(user()) // { name: 'Jane', age: 31 }

// 替换整个对象
user({ name: 'Guest', age: 99 })
```

### `createEffect`

`createEffect` 用于创建副作用。它接收一个函数，该函数会立即执行一次，然后在其依赖的任何 `Store` 发生变化时自动重新执行。

```typescript
import { createStore, createEffect } from './src/reactive'

const count = createStore(0)

createEffect(() => {
  // 当 count 的值变化时，这个 effect 会重新执行
  console.log('The current count is:', count())
})
// > The current count is: 0

count(5)
// > The current count is: 5
```

### `createComputed`

`createComputed` 用于根据现有状态创建派生的、可缓存的状态。

- **惰性求值**: `computed` 的 getter 函数只有在它被读取时才会执行。
- **自动缓存**: 只要其依赖的状态没有改变，多次访问 `computed` 将返回缓存的值，而不会重新计算。

```typescript
import { createStore, createComputed, createEffect } from './src/reactive'

const firstName = createStore('John')
const lastName = createStore('Doe')

const fullName = createComputed(() => {
  console.log('Calculating full name...')
  return `${firstName()} ${lastName()}`
})

// 在 effect 中使用 computed
createEffect(() => {
  console.log('Full name is:', fullName())
})
// > Calculating full name...
// > Full name is: John Doe

// 多次访问，不会重新计算
console.log(fullName()) // "John Doe" (不会打印 "Calculating...")

// 更新依赖，computed 不会立即重新计算
lastName('Smith')

// 读取 computed 时，才会重新计算
console.log(fullName())
// > Calculating full name...
// > Full name is: John Smith
// (effect 也会自动执行)
```

## 高级 API

### `batch`

`batch` 用于将多次状态更新合并为一次，从而只触发一次下游更新。这对于性能优化非常有用。

```typescript
import { createStore, createEffect, batch } from './src/reactive'

const store = createStore(0)

createEffect(() => {
  console.log('Effect ran with value:', store())
})
// > Effect ran with value: 0

batch(() => {
  store(1)
  store(2)
  store(3) // 在 batch 内部，effect 不会执行
})
// batch 结束后，effect 只会执行一次，使用最新的值
// > Effect ran with value: 3
```

### `untrack`

`untrack` 允许你在一个响应式上下文中（如 `effect`）读取状态，但**不**建立依赖关系。

```typescript
const count = createStore(0)
const other = createStore(100)

createEffect(() => {
  // count 是依赖
  console.log('Count is:', count())

  // other 不是依赖
  untrack(() => {
    console.log('Other value is:', other())
  })
})
// > Count is: 0
// > Other value is: 100

count(1) // 会触发 effect
// > Count is: 1
// > Other value is: 100

other(200) // 不会触发 effect
```

### `onCleanup`

`onCleanup` 用于在 `effect` 内部注册一个清理函数。该函数会在 `effect` 下次重新执行之前被调用，非常适合用于取消异步操作或移除事件监听器。

```typescript
createEffect(() => {
  const timer = setInterval(() => {
    console.log('tick')
  }, 1000)

  // 当 effect 重新执行或被销毁时，清除定时器
  onCleanup(() => {
    clearInterval(timer)
  })
})
```

---

# 渲染系统

渲染系统基于上述响应式能力，将数据自动映射到 DOM。核心入口是 `insert` 函数，它接收一个 `Renderable` 并将其插入到指定 DOM 位置，同时为其中的响应式数据建立自动更新。

## `Renderable` 类型

`Renderable` 是渲染系统能处理的所有值的联合类型：

| 类型                             | 行为                             |
| -------------------------------- | -------------------------------- |
| `string` / `number`              | 渲染为文本节点                   |
| `Node`                           | 直接插入 DOM                     |
| `null` / `undefined` / `boolean` | 不渲染任何内容                   |
| `Renderable[]`                   | 递归展开，依次渲染每个元素       |
| `Signal<Renderable>`             | 响应式渲染，值变化时自动更新 DOM |

## `insert`

`insert` 将 `Renderable` 插入到父节点中，可选指定锚点（在锚点前插入）。

```typescript
import { insert } from './src/component'
import { createStore, createComputed } from './src/reactive'

const parent = document.getElementById('app')!
```

### 静态渲染

```typescript
// 文本
insert('hello', parent)

// 数字
insert(42, parent)

// DOM 节点
const span = document.createElement('span')
insert(span, parent)

// 数组（支持嵌套）
insert(['hello', ' ', 'world'], parent)
```

### 响应式渲染

当 `Renderable` 中包含 `Signal`（如 `Store`、`Computed`），渲染系统会自动追踪变化并更新 DOM：

```typescript
const name = createStore('Alice')

// name 变化时，对应文本节点自动更新
insert(name, parent)

name('Bob') // DOM 自动变为 "Bob"
```

### 混合使用

静态内容和响应式数据可以自由组合：

```typescript
const user = createStore({ age: 25, name: 'Alice' })

insert(['用户: ', user.name, '，年龄: ', user.age], parent)
// 渲染: "用户: Alice，年龄: 25"

user.name('Bob')
// 自动更新为: "用户: Bob，年龄: 25"
```

### 条件渲染

通过 `createComputed` 实现条件分支：

```typescript
const loggedIn = createStore(false)
const username = createStore('Guest')

const view = createComputed(() => {
  if (loggedIn()) {
    return ['欢迎, ', username]
  } else {
    return '请登录'
  }
})

insert(view, parent)
// 渲染: "请登录"

loggedIn(true)
// 自动切换为: "欢迎, Guest"

username('Alice')
// 自动更新为: "欢迎, Alice"
```

### 锚点插入

第三个参数指定锚点，内容会插入到锚点之前：

```typescript
const anchor = document.getElementById('anchor')!
insert('在锚点前插入', parent, anchor)
```
