import { describe, expect, test, vi } from 'vitest'

import type { Computed, Observer } from '../src/reactive'

import {
  batch,
  BatchedObservers,
  CHILDREN,
  createComputed,
  createEffect,
  createObserver,
  createRootScope,
  createScope,
  createStore,
  dispose,
  flushObservers,
  isComputed,
  isObserver,
  isSignal,
  OBSERVERS,
  ObserverState,
  onCleanup,
  runObserver,
  runWithScope,
  SIGNALS,
  syncObserver,
  track,
  TrackingObserver,
  trigger,
  untrack,
} from '../src/reactive'

describe('createStore', () => {
  test('创建基础类型 store', () => {
    const store = createStore(1)
    expect(store()).toBe(1)
  })

  test('创建字符串类型 store', () => {
    const store = createStore('hello')
    expect(store()).toBe('hello')
  })

  test('创建对象类型 store', () => {
    const data = { a: 1, b: 2 }
    const store = createStore(data)
    expect(store()).toBe(data)
  })

  test('创建嵌套对象 store', () => {
    const data = { obj: { bar: 'test', foo: 1 } }
    const store = createStore(data)
    expect(store()).toBe(data)
  })
})

describe('store getter', () => {
  test('读取基础类型值', () => {
    const store = createStore(42)
    expect(store()).toBe(42)
  })

  test('读取对象值', () => {
    const obj = { count: 10, name: 'test' }
    const store = createStore(obj)
    expect(store()).toBe(obj)
  })

  test('读取嵌套属性值', () => {
    const data = { a: { b: { c: 'deep' } } }
    const store = createStore(data)
    expect(store.a()).toBe(data.a)
    expect(store.a.b()).toBe(data.a.b)
    expect(store.a.b.c()).toBe(data.a.b.c)
  })
})

describe('store setter', () => {
  test('写入基础类型值', () => {
    const store = createStore(1)
    store(2)
    expect(store()).toBe(2)
  })

  test('使用函数更新值', () => {
    const store = createStore(10)
    store((v) => v + 5)
    expect(store()).toBe(15)
  })

  test('写入嵌套属性', () => {
    const data = { a: 1, b: 2 }
    const store = createStore(data)
    store.a(100)
    expect(store.a()).toBe(100)
    expect(store.b()).toBe(2)
  })

  test('子节点写入同步到父节点', () => {
    const data = { a: 1, b: 2 }
    const store = createStore(data)
    store.a(999)
    expect(store().a).toBe(999)
  })

  test('相同值不触发更新', () => {
    const store = createStore(1)
    let runCount = 0
    const observer = createObserver(() => {
      store()
      runCount++
    })
    runObserver(observer)
    expect(runCount).toBe(1)
    store(1)
    expect(runCount).toBe(1)
    store(2)
    expect(runCount).toBe(2)
  })
})

describe('store proxy 行为', () => {
  test('惰性创建子节点', () => {
    const data = { x: 10, y: 20 }
    const store = createStore(data)
    expect(store[CHILDREN]).toBeUndefined()
    expect(store.x()).toBe(10)
    expect(store[CHILDREN]).toBeDefined()
    expect(store[CHILDREN]?.x).toBe(store.x)
    expect(store[CHILDREN]?.y).toBeUndefined()
  })

  test('子节点缓存 - 多次访问返回相同引用', () => {
    const data = { key: 'value' }
    const store = createStore(data)
    const first = store.key
    const second = store.key
    expect(first).toBe(second)
  })

  test('深层链式访问', () => {
    const data = { level1: { level2: { level3: { value: 'found' } } } }
    const store = createStore(data)
    expect(store.level1.level2.level3.value()).toBe('found')
  })
})

describe('store 边界情况', () => {
  test('null 值', () => {
    const store = createStore(null)
    expect(store()).toBe(null)
  })

  test('undefined 值', () => {
    const store = createStore(undefined)
    // eslint-disable-next-line @typescript-eslint/no-confusing-void-expression
    expect(store()).toBe(undefined)
  })

  test('数组支持', () => {
    const data = [1, 2, 3]
    const store = createStore(data)
    expect(store()).toBe(data)
    expect(store[0]()).toBe(data[0])
  })

  test('覆盖整个对象', () => {
    const data = { old: 'value' }
    const store = createStore(data)
    const newData = { old: 'new' }
    store(newData)
    expect(store()).toBe(newData)
  })

  test('函数属性', () => {
    const data = { fn: () => 'test' }
    const store = createStore(data)
    expect(store.fn()).toBe(data.fn)
    expect(store.fn()()).toBe('test')
    const newFn = () => 'new'
    store.fn(() => newFn)
    expect(store.fn()).toBe(newFn)
    expect(store.fn()()).toBe('new')
  })
})

describe('createObserver', () => {
  test('创建时不立即执行回调', () => {
    const fn = vi.fn()
    createObserver(fn)
    expect(fn).not.toHaveBeenCalled()
  })

  test('初始状态为 STALE', () => {
    const observer = createObserver(() => {
      /* empty */
    })
    expect(observer.state).toBe(ObserverState.STALE)
  })

  test('初始 level 为 0', () => {
    const observer = createObserver(() => {
      /* empty */
    })
    expect(observer.level).toBe(0)
  })

  test('初始无父节点', () => {
    const observer = createObserver(() => {
      /* empty */
    })
    expect(observer.parent).toBeNull()
  })

  test('初始无子节点', () => {
    const observer = createObserver(() => {
      /* empty */
    })
    expect(observer.children).toBeNull()
  })

  test('初始无依赖信号', () => {
    const observer = createObserver(() => {
      /* empty */
    })
    expect(observer[SIGNALS]).toBeNull()
  })

  test('初始无清理函数', () => {
    const observer = createObserver(() => {
      /* empty */
    })
    expect(observer.cleanups).toBeNull()
  })

  test('runObserver 执行 observer', () => {
    const fn = vi.fn()
    const observer = createObserver(fn)
    runObserver(observer)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})

describe('track', () => {
  test('无 ActiveScope 时 track 不做任何操作', () => {
    const store = createStore(1)
    track(store)
    expect(store[OBSERVERS]).toBeNull()
  })

  test('track 将 observer 添加到 store 的 OBSERVERS 集合', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
    })
    runObserver(observer)
    expect(store[OBSERVERS]).toBeDefined()
    expect(store[OBSERVERS]?.has(observer)).toBe(true)
  })

  test('track 将 store 添加到 observer 的 SIGNALS 集合', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
    })
    runObserver(observer)
    expect(observer[SIGNALS]).toBeDefined()
    expect(observer[SIGNALS]?.has(store)).toBe(true)
  })

  test('track 递归追踪父节点', () => {
    const store = createStore({ a: { b: 1 } })
    const observer = createObserver(() => {
      store.a.b()
    })
    runObserver(observer)
    expect(store[OBSERVERS]?.has(observer)).toBe(true)
    expect(store.a[OBSERVERS]?.has(observer)).toBe(true)
    expect(store.a.b[OBSERVERS]?.has(observer)).toBe(true)
  })
})

describe('trigger', () => {
  test('trigger 执行所有观察该 store 的 observer', () => {
    const store = createStore(1)
    let runCount = 0
    const observer = createObserver(() => {
      store()
      runCount++
    })
    runObserver(observer)
    expect(runCount).toBe(1)
    trigger(store)
    expect(runCount).toBe(2)
  })

  test('store 无 observer 时 trigger 不做任何操作', () => {
    const store = createStore(1)
    expect(() => {
      trigger(store)
    }).not.toThrow()
  })

  test('多个 observer 可以观察同一个 store', () => {
    const store = createStore(1)
    let count1 = 0
    let count2 = 0
    const observer1 = createObserver(() => {
      store()
      count1++
    })
    const observer2 = createObserver(() => {
      store()
      count2++
    })
    runObserver(observer1)
    runObserver(observer2)
    expect(count1).toBe(1)
    expect(count2).toBe(1)
    trigger(store)
    expect(count1).toBe(2)
    expect(count2).toBe(2)
  })

  test('trigger 将直接依赖 observer 标记为 STALE', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
    })
    runObserver(observer)
    expect(observer.state).toBe(ObserverState.SYNCED)

    // 使用 batch 阻止立即执行，观察状态变化
    batch(() => {
      trigger(store)
      expect(observer.state).toBe(ObserverState.STALE)
    })
  })

  test('trigger 将间接依赖 observer 标记为 UNRESOLVED', () => {
    const store = createStore(1)
    const computed = createComputed(() => store() * 2)
    const observer = createObserver(() => {
      computed()
    })
    runObserver(observer)
    expect(observer.state).toBe(ObserverState.SYNCED)

    batch(() => {
      trigger(store)
      // computed 直接依赖 store，标记为 STALE
      expect(computed.state).toBe(ObserverState.STALE)
      // observer 间接依赖 store（通过 computed），标记为 UNRESOLVED
      expect(observer.state).toBe(ObserverState.UNRESOLVED)
    })
  })

  test('trigger 链式传播 UNRESOLVED 状态', () => {
    const store = createStore(1)
    const computed1 = createComputed(() => store() * 2)
    const computed2 = createComputed(() => computed1() + 1)
    const observer = createObserver(() => {
      computed2()
    })
    runObserver(observer)

    batch(() => {
      trigger(store)
      expect(computed1.state).toBe(ObserverState.STALE)
      expect(computed2.state).toBe(ObserverState.UNRESOLVED)
      expect(observer.state).toBe(ObserverState.UNRESOLVED)
    })
  })
})

describe('dispose', () => {
  test('dispose 从所有追踪的 store 中移除 observer', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
    })
    runObserver(observer)
    expect(store[OBSERVERS]?.has(observer)).toBe(true)
    dispose(observer)
    expect(store[OBSERVERS]?.has(observer)).toBe(false)
  })

  test('dispose 清空 observer 的 SIGNALS 集合', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
    })
    runObserver(observer)
    expect(observer[SIGNALS]).not.toBeNull()
    dispose(observer)
    expect(observer[SIGNALS]).toBeNull()
  })

  test('dispose 处理没有 sources 的 observer', () => {
    const observer = createObserver(() => {
      /* empty */
    })
    expect(() => {
      dispose(observer)
    }).not.toThrow()
  })

  test('dispose 执行所有 cleanup 函数', () => {
    const cleanup1 = vi.fn()
    const cleanup2 = vi.fn()
    const observer = createObserver(() => {
      onCleanup(cleanup1)
      onCleanup(cleanup2)
    })
    runObserver(observer)
    expect(cleanup1).not.toHaveBeenCalled()
    expect(cleanup2).not.toHaveBeenCalled()
    dispose(observer)
    expect(cleanup1).toHaveBeenCalledTimes(1)
    expect(cleanup2).toHaveBeenCalledTimes(1)
  })

  test('dispose 清空 observer 的 CLEANUPS', () => {
    const observer = createObserver(() => {
      onCleanup(() => {
        /* empty */
      })
    })
    runObserver(observer)
    expect(observer.cleanups).not.toBeNull()
    dispose(observer)
    expect(observer.cleanups).toBeNull()
  })

  test('dispose 重置状态为 SYNCED', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
    })
    runObserver(observer)

    // 使用 batch 阻止立即执行，观察状态变化
    batch(() => {
      store(2)
      expect(observer.state).toBe(ObserverState.STALE)
      dispose(observer)
      expect(observer.state).toBe(ObserverState.SYNCED)
    })
  })
})

describe('runObserver', () => {
  test('在执行前清理 observer', () => {
    const store1 = createStore(1)
    const store2 = createStore(2)
    let useStore1 = true
    const observer = createObserver(() => {
      if (useStore1) {
        store1()
      } else {
        store2()
      }
    })
    runObserver(observer)
    expect(store1[OBSERVERS]?.has(observer)).toBe(true)
    expect(store2[OBSERVERS]).toBeNull()
    useStore1 = false
    runObserver(observer)
    expect(store1[OBSERVERS]?.has(observer)).toBe(false)
    expect(store2[OBSERVERS]?.has(observer)).toBe(true)
  })

  test('正确设置和恢复 TrackingObserver', () => {
    expect(TrackingObserver).toBe(null)
    let capturedObserver: unknown = null
    const observer = createObserver(() => {
      capturedObserver = TrackingObserver
    })
    runObserver(observer)
    expect(capturedObserver).toBe(observer)
    expect(TrackingObserver).toBe(null)
  })

  test('嵌套 observer 执行时正确恢复 TrackingObserver', () => {
    const outerStore = createStore('outer')
    const innerStore = createStore('inner')
    let outerObserverRef: unknown = null
    let innerObserverRef: unknown = null

    const outerObserver = createObserver(() => {
      outerObserverRef = TrackingObserver
      outerStore()
      const innerObserver = createObserver(() => {
        innerObserverRef = TrackingObserver
        innerStore()
      })
      runObserver(innerObserver)
    })
    runObserver(outerObserver)

    expect(outerObserverRef).toBe(outerObserver)
    expect(innerObserverRef).not.toBe(outerObserver)
    expect(TrackingObserver).toBe(null)
  })

  test('observer 抛出错误时正确恢复 TrackingObserver', () => {
    expect(TrackingObserver).toBe(null)
    const observer = createObserver(() => {
      throw new Error('test error')
    })
    expect(() => {
      runObserver(observer)
    }).toThrow('test error')
    expect(TrackingObserver).toBe(null)
  })
})

describe('Observer 与 Store 集成测试', () => {
  test('store setter 触发 observer 重新执行', () => {
    const store = createStore(1)
    let value = 0
    const observer = createObserver(() => {
      value = store()
    })
    runObserver(observer)
    expect(value).toBe(1)
    store(10)
    expect(value).toBe(10)
  })

  test('observer 追踪函数内读取的所有 store', () => {
    const store1 = createStore(1)
    const store2 = createStore(2)
    let sum = 0
    const observer = createObserver(() => {
      sum = store1() + store2()
    })
    runObserver(observer)
    expect(sum).toBe(3)
    expect(observer[SIGNALS]?.size).toBe(2)
    store1(10)
    expect(sum).toBe(12)
    store2(20)
    expect(sum).toBe(30)
  })

  test('observer 重新执行后停止追踪旧 store（依赖清理）', () => {
    const store1 = createStore(1)
    const store2 = createStore(2)
    let useStore1 = true
    let runCount = 0
    const observer = createObserver(() => {
      runCount++
      if (useStore1) {
        store1()
      } else {
        store2()
      }
    })
    runObserver(observer)
    expect(runCount).toBe(1)
    store1(10)
    expect(runCount).toBe(2)
    useStore1 = false
    store1(20)
    expect(runCount).toBe(3)
    store1(30)
    expect(runCount).toBe(3)
    store2(100)
    expect(runCount).toBe(4)
  })

  test('访问嵌套属性时追踪父节点', () => {
    const store = createStore({ a: { b: 1 } })
    let value = 0
    const observer = createObserver(() => {
      value = store.a.b()
    })
    runObserver(observer)
    expect(value).toBe(1)
    store.a.b(10)
    expect(value).toBe(10)
  })

  test('更新父节点触发子节点 observer', () => {
    const store = createStore({ a: 1 })
    let value = 0
    const observer = createObserver(() => {
      value = store.a()
    })
    runObserver(observer)
    expect(value).toBe(1)
    store({ a: 100 })
    expect(value).toBe(100)
  })
})

describe('createComputed', () => {
  test('创建基础 computed', () => {
    const store = createStore(1)
    const doubled = createComputed(() => store() * 2)
    expect(doubled()).toBe(2)
  })

  test('computed 依赖未变时，访问时不重新计算', () => {
    const store = createStore(1)
    let computeCount = 0
    const doubled = createComputed(() => {
      computeCount++
      return store() * 2
    })
    doubled()
    expect(computeCount).toBe(1)
    doubled()
    expect(computeCount).toBe(1)
  })

  test('computed 依赖变化时不立即重新计算，而是在下一次访问时重新计算', () => {
    const store = createStore(1)
    let computeCount = 0
    const doubled = createComputed(() => {
      computeCount++
      return store() * 2
    })
    expect(computeCount).toBe(0)
    expect(doubled()).toBe(2)
    expect(computeCount).toBe(1)
    store(2)
    expect(computeCount).toBe(1)
    expect(doubled()).toBe(4)
    expect(computeCount).toBe(2)
  })

  test('computed 可被 observer 追踪', () => {
    const store = createStore(1)
    const doubled = createComputed(() => store() * 2)
    let value = 0
    const observer = createObserver(() => {
      value = doubled()
    })
    runObserver(observer)
    expect(value).toBe(2)
    store(5)
    expect(value).toBe(10)
  })

  test('computed 链式依赖', () => {
    const store = createStore(1)
    const doubled = createComputed(() => store() * 2)
    const quadrupled = createComputed(() => doubled() * 2)
    expect(quadrupled()).toBe(4)
    store(3)
    expect(quadrupled()).toBe(12)
  })

  test('computed 多依赖', () => {
    const a = createStore(1)
    const b = createStore(2)
    const sum = createComputed(() => a() + b())
    expect(sum()).toBe(3)
    a(10)
    expect(sum()).toBe(12)
    b(20)
    expect(sum()).toBe(30)
  })

  test('computed 带初始值', () => {
    const store = createStore(1)
    const doubled = createComputed((prev) => {
      return store() * 2 + prev
    }, 100)
    expect(doubled()).toBe(102)
  })

  test('computed 值未变时不触发下游 observer', () => {
    const store = createStore(1)
    const isPositive = createComputed(() => store() > 0)
    let runCount = 0
    const observer = createObserver(() => {
      isPositive()
      runCount++
    })
    runObserver(observer)
    expect(runCount).toBe(1)
    store(2)
    expect(runCount).toBe(1)
    store(-1)
    expect(runCount).toBe(2)
  })

  test('computed 嵌套属性依赖', () => {
    const store = createStore({ user: { age: 20, name: 'test' } })
    const info = createComputed(
      () => `${store.user.name()} is ${store.user.age().toFixed()}`,
    )
    expect(info()).toBe('test is 20')
    store.user.age(30)
    expect(info()).toBe('test is 30')
  })

  test('computed 循环依赖检测 - 自引用', () => {
    const computed: Computed<number> = createComputed(() => computed() + 1)
    expect(() => computed()).toThrow('Circular dependency detected in computed')
  })

  test('computed 循环依赖检测 - 间接引用', () => {
    const a: Computed<number> = createComputed(() => b() + 1)
    const b: Computed<number> = createComputed(() => a() + 1)
    expect(() => a()).toThrow('Circular dependency detected in computed')
  })
})

describe('batch', () => {
  test('batch 内多次更新只触发一次 observer', () => {
    const store = createStore(1)
    let runCount = 0
    const observer = createObserver(() => {
      store()
      runCount++
    })
    runObserver(observer)
    expect(runCount).toBe(1)

    batch(() => {
      store(2)
      store(3)
      store(4)
    })
    expect(runCount).toBe(2)
    expect(store()).toBe(4)
  })

  test('batch 返回函数返回值', () => {
    const result = batch(() => 'hello')
    expect(result).toBe('hello')
  })

  test('batch 嵌套时只在最外层执行 observers', () => {
    const store = createStore(1)
    let runCount = 0
    const observer = createObserver(() => {
      store()
      runCount++
    })
    runObserver(observer)
    expect(runCount).toBe(1)

    batch(() => {
      store(2)
      batch(() => {
        store(3)
      })
      expect(runCount).toBe(1)
      store(4)
    })
    expect(runCount).toBe(2)
  })

  test('batch 内 PendingObservers 被正确设置', () => {
    expect(BatchedObservers).toBe(null)
    batch(() => {
      expect(BatchedObservers).not.toBe(null)
    })
    expect(BatchedObservers).toBe(null)
  })

  test('batch 内多个 store 更新', () => {
    const store1 = createStore(1)
    const store2 = createStore(2)
    let runCount = 0
    const observer = createObserver(() => {
      store1()
      store2()
      runCount++
    })
    runObserver(observer)
    expect(runCount).toBe(1)

    batch(() => {
      store1(10)
      store2(20)
    })
    expect(runCount).toBe(2)
  })

  test('batch 抛出异常时正确恢复 BatchedObservers', () => {
    expect(BatchedObservers).toBe(null)
    expect(() => {
      batch(() => {
        expect(BatchedObservers).not.toBe(null)
        throw new Error('test error')
      })
    }).toThrow('test error')
    expect(BatchedObservers).toBe(null)
  })
})

describe('untrack', () => {
  test('untrack 内读取 store 不建立依赖', () => {
    const store = createStore(1)
    let runCount = 0
    const observer = createObserver(() => {
      untrack(() => store())
      runCount++
    })
    runObserver(observer)
    expect(runCount).toBe(1)
    store(2)
    expect(runCount).toBe(1)
  })

  test('untrack 返回函数返回值', () => {
    const store = createStore('hello')
    const result = untrack(() => store())
    expect(result).toBe('hello')
  })

  test('untrack 后恢复 TrackingObserver', () => {
    let innerObserver: unknown = null
    let outerObserver: unknown = null
    const store = createStore(1)

    const observer = createObserver(() => {
      outerObserver = TrackingObserver
      untrack(() => {
        innerObserver = TrackingObserver
      })
      store()
    })
    runObserver(observer)

    expect(outerObserver).toBe(observer)
    expect(innerObserver).toBe(null)
  })

  test('untrack 部分依赖', () => {
    const store1 = createStore(1)
    const store2 = createStore(2)
    let runCount = 0
    const observer = createObserver(() => {
      store1()
      untrack(() => store2())
      runCount++
    })
    runObserver(observer)
    expect(runCount).toBe(1)
    store1(10)
    expect(runCount).toBe(2)
    store2(20)
    expect(runCount).toBe(2)
  })

  test('untrack 抛出异常时正确恢复 TrackingObserver', () => {
    let capturedObserver: unknown = null
    const observer = createObserver(() => {
      capturedObserver = TrackingObserver
      expect(() => {
        untrack(() => {
          expect(TrackingObserver).toBe(null)
          throw new Error('test error')
        })
      }).toThrow('test error')
      expect(TrackingObserver).toBe(observer)
    })
    runObserver(observer)
    expect(capturedObserver).toBe(observer)
    expect(TrackingObserver).toBe(null)
  })
})

describe('onCleanup', () => {
  test('onCleanup 注册清理函数', () => {
    const cleanup = vi.fn()
    const observer = createObserver(() => {
      onCleanup(cleanup)
    })
    runObserver(observer)
    expect(cleanup).not.toHaveBeenCalled()
    dispose(observer)
    expect(cleanup).toHaveBeenCalledTimes(1)
  })

  test('onCleanup 在 observer 重新执行前调用', () => {
    const store = createStore(1)
    const cleanup = vi.fn()
    const observer = createObserver(() => {
      onCleanup(cleanup)
      store()
    })
    runObserver(observer)
    expect(cleanup).not.toHaveBeenCalled()
    store(2)
    expect(cleanup).toHaveBeenCalledTimes(1)
  })

  test('onCleanup 多个清理函数按注册顺序执行', () => {
    const order: number[] = []
    const observer = createObserver(() => {
      onCleanup(() => order.push(1))
      onCleanup(() => order.push(2))
      onCleanup(() => order.push(3))
    })
    runObserver(observer)
    dispose(observer)
    expect(order).toEqual([1, 2, 3])
  })

  test('onCleanup 在 ActiveScope 外调用不做任何操作', () => {
    expect(() => {
      onCleanup(() => {
        /* empty */
      })
    }).not.toThrow()
  })

  test('onCleanup 每次执行重新注册', () => {
    const store = createStore(1)
    const cleanup = vi.fn()
    const observer = createObserver(() => {
      onCleanup(cleanup)
      store()
    })
    runObserver(observer)
    store(2)
    expect(cleanup).toHaveBeenCalledTimes(1)
    store(3)
    expect(cleanup).toHaveBeenCalledTimes(2)
  })
})

describe('createEffect', () => {
  test('创建 effect 并立即执行', () => {
    const fn = vi.fn()
    createEffect(fn)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  test('effect 自动追踪依赖', () => {
    const store = createStore(1)
    let value = 0
    createEffect(() => {
      value = store()
    })
    expect(value).toBe(1)
    store(10)
    expect(value).toBe(10)
  })

  test('effect 响应多个 store 变化', () => {
    const store1 = createStore(1)
    const store2 = createStore(2)
    let sum = 0
    createEffect(() => {
      sum = store1() + store2()
    })
    expect(sum).toBe(3)
    store1(10)
    expect(sum).toBe(12)
    store2(20)
    expect(sum).toBe(30)
  })

  test('effect 返回 observer 对象', () => {
    const observer = createEffect(() => {
      /* empty */
    })
    expect(observer).toBeDefined()
    expect(observer.callback).toBeDefined()
    expect(observer[SIGNALS]).toBeDefined()
  })

  test('effect 清理函数正常工作', () => {
    const store = createStore(1)
    const cleanup = vi.fn()
    createEffect(() => {
      onCleanup(cleanup)
      store()
    })
    expect(cleanup).not.toHaveBeenCalled()
    store(2)
    expect(cleanup).toHaveBeenCalledTimes(1)
  })
})

describe('isObserver', () => {
  test('Observer 对象返回 true', () => {
    const observer = createObserver(() => {
      /* empty */
    })
    expect(isObserver(observer)).toBe(true)
  })

  test('Computed 对象返回 true', () => {
    const store = createStore(1)
    const computed = createComputed(() => store() * 2)
    expect(isObserver(computed)).toBe(true)
  })

  test('Store 不是 Observer', () => {
    const store = createStore(1)
    expect(isObserver(store)).toBe(false)
  })

  test('普通对象不是 Observer', () => {
    const obj = { foo: 'bar' }
    expect(isObserver(obj)).toBe(false)
  })

  test('null 不是 Observer', () => {
    expect(isObserver(null)).toBe(false)
  })

  test('undefined 不是 Observer', () => {
    expect(isObserver(undefined)).toBe(false)
  })

  test('普通函数不是 Observer', () => {
    const fn = () => 'test'
    expect(isObserver(fn)).toBe(false)
  })
})

describe('isSignal', () => {
  test('Store 是 Signal', () => {
    const store = createStore(1)
    expect(isSignal(store)).toBe(true)
  })

  test('Computed 是 Signal', () => {
    const store = createStore(1)
    const computed = createComputed(() => store() * 2)
    expect(isSignal(computed)).toBe(true)
  })

  test('Observer 不是 Signal', () => {
    const observer = createObserver(() => {
      /* empty */
    })
    expect(isSignal(observer)).toBe(false)
  })

  test('普通函数不是 Signal', () => {
    const fn = () => 'test'
    expect(isSignal(fn)).toBe(false)
  })

  test('null 不是 Signal', () => {
    expect(isSignal(null)).toBe(false)
  })

  test('undefined 不是 Signal', () => {
    expect(isSignal(undefined)).toBe(false)
  })

  test('普通对象不是 Signal', () => {
    const obj = { foo: 'bar' }
    expect(isSignal(obj)).toBe(false)
  })
})

describe('isComputed', () => {
  test('Computed 对象返回 true', () => {
    const store = createStore(1)
    const computed = createComputed(() => store() * 2)
    expect(isComputed(computed)).toBe(true)
  })

  test('普通 Observer 不是 Computed', () => {
    const observer = createObserver(() => {
      /* empty */
    })
    expect(isComputed(observer)).toBe(false)
  })

  test('Store 不是 Computed', () => {
    const store = createStore(1)
    expect(isComputed(store)).toBe(false)
  })

  test('普通对象不是 Computed', () => {
    const obj = { foo: 'bar' }
    expect(isComputed(obj)).toBe(false)
  })

  test('null 不是 Computed', () => {
    expect(isComputed(null)).toBe(false)
  })

  test('undefined 不是 Computed', () => {
    expect(isComputed(undefined)).toBe(false)
  })

  test('普通函数不是 Computed', () => {
    const fn = () => 'test'
    expect(isComputed(fn)).toBe(false)
  })
})

describe('flushObservers', () => {
  test('空数组不执行任何操作', () => {
    expect(() => {
      flushObservers([])
    }).not.toThrow()
  })

  test('同步执行传入的 observers', () => {
    const store = createStore(1)
    let value = 0
    const observer = createObserver(() => {
      value = store()
    })
    flushObservers([observer])
    expect(value).toBe(1)
    store(10)
    expect(value).toBe(10)
  })

  test('批量同步多个 observers', () => {
    const store1 = createStore(1)
    const store2 = createStore(2)
    let value1 = 0
    let value2 = 0
    const observer1 = createObserver(() => {
      value1 = store1()
    })
    const observer2 = createObserver(() => {
      value2 = store2()
    })

    flushObservers([observer1, observer2])
    expect(value1).toBe(1)
    expect(value2).toBe(2)
  })
})

describe('Observer 父子关系', () => {
  test('嵌套创建 observer 建立父子关系', () => {
    let childObserver: null | Observer = null
    const parentObserver = createObserver(() => {
      childObserver = createObserver(() => {
        /* empty */
      })
    })
    runObserver(parentObserver)
    expect(childObserver).not.toBeNull()
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(childObserver!.parent).toBe(parentObserver)
  })

  test('子 observer 的 level 为父 level 加一', () => {
    let childObserver: null | Observer = null
    const parentObserver = createObserver(() => {
      childObserver = createObserver(() => {
        /* empty */
      })
    })
    runObserver(parentObserver)
    expect(parentObserver.level).toBe(0)
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(childObserver!.level).toBe(1)
  })

  test('父 observer 的 children 包含子 observer', () => {
    let childObserver: null | Observer = null
    const parentObserver = createObserver(() => {
      childObserver = createObserver(() => {
        /* empty */
      })
    })
    runObserver(parentObserver)
    expect(parentObserver.children).not.toBeNull()
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(parentObserver.children!.has(childObserver!)).toBe(true)
  })

  test('清理父 observer 时清理子 observer', () => {
    const cleanup = vi.fn()
    let childObserver: null | Observer = null
    const parentObserver = createObserver(() => {
      childObserver = createObserver(() => {
        onCleanup(cleanup)
      })
      runObserver(childObserver)
    })
    runObserver(parentObserver)
    expect(cleanup).not.toHaveBeenCalled()
    dispose(parentObserver)
    expect(cleanup).toHaveBeenCalledTimes(1)
  })

  test('多层嵌套 observer', () => {
    let level1: null | Observer = null
    let level2: null | Observer = null
    const root = createObserver(() => {
      level1 = createObserver(() => {
        level2 = createObserver(() => {
          /* empty */
        })
      })
      runObserver(level1)
    })
    runObserver(root)
    expect(root.level).toBe(0)
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(level1!.level).toBe(1)
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(level2!.level).toBe(2)
  })
})

describe('syncObserver', () => {
  test('已同步的 observer 不重复执行', () => {
    const store = createStore(1)
    let runCount = 0
    const observer = createObserver(() => {
      store()
      runCount++
    })
    runObserver(observer)
    expect(runCount).toBe(1)
    expect(observer.state).toBe(ObserverState.SYNCED)
    syncObserver(observer)
    expect(runCount).toBe(1)
  })

  test('STALE 状态 observer 执行后变为 SYNCED', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
    })
    syncObserver(observer)
    expect(observer.state).toBe(ObserverState.SYNCED)
  })

  test('UNRESOLVED 状态 observer 依赖 computed 未变时不重新执行', () => {
    const store = createStore(15)
    const clamped = createComputed(() => Math.min(store(), 10))
    let runCount = 0
    const observer = createObserver(() => {
      clamped()
      runCount++
    })
    runObserver(observer)
    expect(runCount).toBe(1)
    expect(clamped()).toBe(10)

    // 使用 batch 阻止立即执行
    batch(() => {
      // store 从 15 变为 20，但 computed 结果仍为 10，observer 为 UNRESOLVED
      store(20)
      expect(observer.state).toBe(ObserverState.UNRESOLVED)
    })
    // batch 结束后 syncObserver 被调用
    // computed 值未变（仍为 10），observer 不应重新执行
    expect(runCount).toBe(1)
    expect(clamped()).toBe(10)
    expect(observer.state).toBe(ObserverState.SYNCED)
  })

  test('UNRESOLVED 状态 observer 依赖 computed 变化时重新执行', () => {
    const store = createStore(5)
    const doubled = createComputed(() => store() * 2)
    let runCount = 0
    const observer = createObserver(() => {
      doubled()
      runCount++
    })
    runObserver(observer)
    expect(runCount).toBe(1)

    batch(() => {
      store(10)
      expect(observer.state).toBe(ObserverState.UNRESOLVED)
    })
    // batch 结束后 observer 被执行
    expect(runCount).toBe(2)
    expect(observer.state).toBe(ObserverState.SYNCED)
  })

  test('祖先链同步 - 从顶层开始向下同步', () => {
    const store = createStore(1)
    let parentRunCount = 0
    let childRunCount = 0
    let childObserver: null | Observer = null

    const parentObserver = createObserver(() => {
      store()
      parentRunCount++
      childObserver = createObserver(() => {
        store()
        childRunCount++
      })
      runObserver(childObserver)
    })
    runObserver(parentObserver)
    expect(parentRunCount).toBe(1)
    expect(childRunCount).toBe(1)

    batch(() => {
      store(2)
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      expect(childObserver!.state).toBe(ObserverState.STALE)
    })
    // batch 结束后，同步子 observer 时会先同步父 observer
    expect(parentRunCount).toBe(2)
    expect(childRunCount).toBe(2)
  })
})

describe('复杂依赖场景', () => {
  test('菱形依赖', () => {
    const source = createStore(1)
    const left = createComputed(() => source() + 1)
    const right = createComputed(() => source() + 2)
    const top = createComputed(() => left() + right())
    expect(top()).toBe(5)
    source(10)
    expect(top()).toBe(23)
  })

  test('条件依赖切换', () => {
    const condition = createStore(true)
    const a = createStore(1)
    const b = createStore(2)
    let runCount = 0
    const observer = createObserver(() => {
      runCount++
      if (condition()) {
        a()
      } else {
        b()
      }
    })
    runObserver(observer)
    expect(runCount).toBe(1)

    a(10)
    expect(runCount).toBe(2)
    b(20)
    expect(runCount).toBe(2)

    condition(false)
    expect(runCount).toBe(3)

    a(100)
    expect(runCount).toBe(3)
    b(200)
    expect(runCount).toBe(4)
  })

  test('computed 值相同时不触发下游更新', () => {
    const store = createStore(5)
    const clamped = createComputed(() => Math.min(store(), 10))
    let runCount = 0
    const observer = createObserver(() => {
      clamped()
      runCount++
    })
    runObserver(observer)
    expect(runCount).toBe(1)

    store(3)
    expect(runCount).toBe(2)

    store(15)
    expect(runCount).toBe(3)
    expect(clamped()).toBe(10)

    store(20)
    expect(runCount).toBe(3)
    expect(clamped()).toBe(10)
  })

  test('避免重复执行', () => {
    const store = createStore(1)
    let parentRunCount = 0
    let childRunCount = 0
    const parentObserver = createObserver(() => {
      const childObserver = createObserver(() => {
        // 故意使子 observer 先收集依赖
        store()
        childRunCount++
      })
      runObserver(childObserver)
      store()
      parentRunCount++
    })
    runObserver(parentObserver)

    expect(parentRunCount).toBe(1)
    expect(childRunCount).toBe(1)

    store(2)
    expect(parentRunCount).toBe(2)
    // 子 observer 不会先执行一次
    expect(childRunCount).toBe(2)
  })

  test('依赖后代 computed', () => {
    const store = createStore(1)
    let observerRunCount = 0
    let computedRunCount = 0
    const observer = createObserver(() => {
      const computed = createComputed(() => {
        computedRunCount++
        return store() * 2
      })
      computed()
      observerRunCount++
    })
    runObserver(observer)

    expect(observerRunCount).toBe(1)
    expect(computedRunCount).toBe(1)

    store(2)
    expect(observerRunCount).toBe(2)
    // 后代 computed 先计算一次，看值有没有改变
    // 这次计算是无法避免的
    // 如果值改变了，会触发祖先 observer 重新计算
    // 祖先 observer 重新计算时，computed 会再次计算
    expect(computedRunCount).toBe(3)
  })

  test('依赖非后代 computed', () => {
    const store = createStore(1)
    let observerRunCount = 0
    let computedRunCount = 0
    const computed = createComputed(() => {
      computedRunCount++
      return store() * 2
    })
    const observer = createObserver(() => {
      computed()
      observerRunCount++
    })
    runObserver(observer)
    expect(observerRunCount).toBe(1)
    expect(computedRunCount).toBe(1)

    store(2)
    expect(observerRunCount).toBe(2)
    // computed 先计算一次，看值有没有改变
    // 如果值改变了，会触发 observer 重新计算
    // 这种情况下，computed 不会再次计算
    expect(computedRunCount).toBe(2)
  })

  test('依赖后代 computed 和 非后代 computed', () => {
    const store = createStore(1)
    let observerRunCount = 0
    let descendantComputedRunCount = 0
    let nonDescendantComputedRunCount = 0
    const nonDescendantComputed = createComputed(() => {
      nonDescendantComputedRunCount++
      return store() * 2
    })
    const observer = createObserver(() => {
      const descendantComputed = createComputed(() => {
        descendantComputedRunCount++
        return store() * 2
      })
      // 故意先收集后代 computed
      descendantComputed()
      nonDescendantComputed()
      observerRunCount++
    })
    runObserver(observer)

    expect(observerRunCount).toBe(1)
    expect(descendantComputedRunCount).toBe(1)
    expect(nonDescendantComputedRunCount).toBe(1)

    store(2)
    expect(observerRunCount).toBe(2)
    // 优先处理非后代 computed，保证最佳性能
    expect(descendantComputedRunCount).toBe(2)
    expect(nonDescendantComputedRunCount).toBe(2)
  })
})

describe('createScope', () => {
  test('隔离作用域内 effect 独立于外部', () => {
    const store = createStore(0)
    let innerCount = 0

    const scope = createScope()
    runWithScope(scope, () => {
      createEffect(() => {
        store()
        innerCount++
      })
    })

    expect(innerCount).toBe(1)
    store(1)
    expect(innerCount).toBe(2)
  })

  test('dispose 清理子 effect', () => {
    const store = createStore(0)
    let count = 0

    const scope = createScope()
    runWithScope(scope, () => {
      createEffect(() => {
        store()
        count++
      })
      expect(count).toBe(1)
    })
    dispose(scope)

    store(1)
    // dispose 后 effect 不再触发
    expect(count).toBe(1)
  })

  test('自动挂载到父作用域 children', () => {
    const parent = createRootScope()
    runWithScope(parent, () => {
      const child = createScope()
      expect(parent.children).not.toBeNull()
      expect(parent.children?.has(child)).toBe(true)
      expect(child.parent).toBe(parent)
    })
  })

  test('父作用域 dispose 时自动清理子作用域', () => {
    const store = createStore(0)
    let count = 0

    const parent = createRootScope()
    runWithScope(parent, () => {
      const child = createScope()
      runWithScope(child, () => {
        createEffect(() => {
          store()
          count++
        })
      })
    })

    expect(count).toBe(1)
    store(1)
    expect(count).toBe(2)

    dispose(parent)
    store(2)
    // 父作用域 dispose 后子 effect 不再触发
    expect(count).toBe(2)
  })
})

describe('createRootScope', () => {
  test('创建独立作用域，不挂载到父作用域', () => {
    const parent = createRootScope()
    runWithScope(parent, () => {
      const independent = createRootScope()
      // 不会被加入父作用域 children
      expect(parent.children).toBeNull()
      expect(independent.parent).toBeNull()
    })
  })

  test('父作用域 dispose 不影响独立子作用域', () => {
    const store = createStore(0)
    let count = 0

    const parent = createRootScope()
    const independentScope = createRootScope()
    runWithScope(parent, () => {
      runWithScope(independentScope, () => {
        createEffect(() => {
          store()
          count++
        })
      })
    })

    expect(count).toBe(1)
    store(1)
    expect(count).toBe(2)

    dispose(parent)
    store(2)
    // 独立作用域不受父作用域 dispose 影响
    expect(count).toBe(3)

    dispose(independentScope)
    store(3)
    // 手动 dispose 后才停止
    expect(count).toBe(3)
  })
})
