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

我们重新分析整个渲染系统
我们一定需要一个 patch 函数
它的功能是以最小的 dom 操作数，将之前的 dom 节点，替换成 最新的 dom 节点
什么时候需要 patch 呢？
插入静态节点不需要，因为这是一次性的操作
只有插入动态节点时需要
什么是动态节点？
signal 对应的节点
如
常见的 createStore('foo')
复杂的 createComputed(() => { if (cond()) { return ['a', store.name] } else { return ['b', store.age] } })
createComputed(() => { if (cond()) { return [divA, divB, divC] } else { return [divB, divC, divA] } })
像这样的动态节点，patch 能很好的保证性能
那么 patch 的参数类型怎么安排呢？
肯定需要之前节点，和最新节点
锚点一定需要吗？父节点一定需要吗？
如果能保证之前节点一定有的话，这两个参数是不需要的，但是为了程序的优雅实现，我们可以加上。
之前节点，和最新节点 需要是什么类型的呢？
为了职责清晰，和统一，我们使用 Node[] 类型
那么这就需要，在调用 patch 时，准备好 之前的和最新的节点数组
我们继续明确插入动态节点的流程
当插入这种动态节点时，后续 signal 有变化，我们的渲染系统应该自动同步
并且为了保证最佳性能，我们应该以最细粒度来同步
比如当 store.name('new') 时，计算属性没有变化（我们的响应式系统只有在访问属性，也就是 store.name() 时才收集依赖）
那么，外层就不用同步，只内层同步就可以了
这要求我们在插入 signal 时，创建 effect ，在 effect 中调用 patch
之前已经分析过，patch 需要的是 准备好的 之前的和最新的节点数组
初始化时 之前的节点数组为空，后续，我们可以将插入完成的节点数组记录下来，
通过闭包，在将来的更新中作为 之前的节点数组 来使用
那么现在只剩最后一个问题 最新的节点数组 怎么拿到呢？
这里的难点在于 signal() 的结果中可以仍包含 signal 如上面提到的
createComputed(() => { if (cond()) { return ['a', store.name] } else { return ['b', store.age] } })
所以，我们不能直接拿 signal() 去 patch
我们需要递归的准备好 最新的节点数组
递归谁呢？
insert 吗？
insert 是我们准备暴露给用户使用的接口
作用是将 Renderable 插入到 parent 中
当然，需要在插入过程中，对于动态节点，需要建立好 effect
看起来可以，我们只需要返回插入的节点，调用完成后拿到的就是最近的节点数组了
但是，有一个问题，insert 会直接插入到父节点中，而我们期望的要求是准备好 最新的节点数组
由 patch 来插入
怎么优雅的解决这个问题呢？
我们需要一个 resolve 函数来将 renderable 解析成 Node[]
resolve 遇到静态内容，如 string | number | boolean 等，生成对应的 Node
遇到 signal 应该怎么办呢？创建 effect 吗？
这样它就不是纯计算函数了，我们可以返回 注释节点 作为占位节点
也就是说 resolve 应该返回 Node[] 和 待处理的 signal
接下来我们需要一个 为每个 待处理的 signal 创建节点并建立 effect 的函数 render
它在 effect 中 resolve(signal()) ,这个 resolve 的结果中就有 最新的节点数组
这样，我们就可以 patch 了
当然这个 resolve 结果 中还有 待处理的 signal
我们递归就可以了
这样就没问题了吗？
初始化时，好像可以，没有多余的 dom 操作
响应式数据改变了呢？
以 createComputed(() => { if (cond()) { return ['a', store.name] } else { return ['b', store.age] } }) 为例
在 store.name('new') 时，确实是最小 dom 操作
在 cond(false) 时，好像就不是了，我们分析下，此时， resolve(signal()) 结果是 [Text, Comment]
patch 后 Comment 替换了 原来的 store.name 对应的 Text Node
然后，在递归时，再将 Comment 替换成 Text
这不是我们想要的结果
怎么优雅的解决这个问题呢？
你接着我的思路，帮我继续深入的分析。
