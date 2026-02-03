# 框架设计说明

## 目标

实现一个数据驱动的UI框架。

## 设计理念

- 直观：不提供语法糖，因为语法糖容易遮盖本质，比如 vue 中的 v-model，solidjs 中的 props 传递等
- 简洁：只提供必要的 API ，不过度设计

## 架构

### 响应式系统

#### 目标

1.  显式依赖收集

只有在显式读取时才收集依赖。

例如

```ts
const store = createStore({ num: 1, str: 'xx', obj: { foo: 1, bar: 'yy' } })
createEffect(() => {
  console.log(store.num()) // 会触发依赖收集
})
createEffect(() => {
  console.log(store.num) // 不会触发依赖收集
})
```

这样设计的目的是为了方便自由的控制依赖收集和触发。
比如我们有下面的组件

```ts
function Input(props: { value: StoreNode }) {
  el = document.createElement('input')
  createEffect(() => {
    el.value = props.value()
  })
}
```

在其它组件如 Form 中使用 Input 组件时

```ts
Input({ value: store.obj.bar })
```

此时，我们的 Form 组件访问了 store.obj.bar，
但是，却不会收集依赖，Input 组件中，调用了 readStore 方法，因此会收集依赖。
这样，Input 组件自己收集依赖，而不是像 Vue 那样，由父组件收集依赖，然后 diff vnode 。

2. 路径依赖收集

例如

```ts
createEffect(() => {
  console.log(store.obj.bar())
})
store.obj({ bar: 'new value' }) // 会触发 effect 重新执行
```

3. 细粒度控制

例如

```ts
createEffect(() => {
  console.log(store.num())
})
store.str('yy') // 不会触发 effect 重新执行
```

这样设计能够保证性能。

4. API 统一

从基础数据类型和引用数据类型创建响应式数据 的 API 统一
派生响应式数据和基础响应式数据 的 API 统一

例如

```ts
// 创建基础数据类型的响应式数据
const count = createStore(0)
// 创建引用数据类型的响应式数据
const user = createStore({ name: 'xx', age: 18 })

const double = createComputed(() => count() * 2)

// 读取响应式数据
count()
user()
double()
```

5. 合理的调度

#### 设计方案

##### 核心概念

### 渲染系统

    1. 组件 API
    2. 系统组件
    3. 基础组件
