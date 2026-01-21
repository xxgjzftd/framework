import { describe, expect, test, vi } from 'vitest'

import {
  ActiveObserver,
  CHILDREN,
  OBSERVERS,
  SIGNALS,
  VALUE,
  cleanObserver,
  createComputed,
  createObserver,
  createStore,
  runObserver,
  track,
  trigger,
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
    const data = { obj: { foo: 1, bar: 'test' } }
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
    const obj = { name: 'test', count: 10 }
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
    createObserver(() => {
      store()
      runCount++
      return runCount
    })
    expect(runCount).toBe(1)
    store(1)
    expect(runCount).toBe(1)
    store(2)
    expect(runCount).toBe(2)
  })
})

describe('proxy 行为', () => {
  test('惰性创建子节点', () => {
    const data = { x: 10, y: 20 }
    const store = createStore(data)
    expect(store[CHILDREN]).toBeUndefined()
    expect(store.x()).toBe(10)
    expect(store[CHILDREN]).toBeDefined()
    expect(store[CHILDREN]!.x).toBe(store.x)
    expect(store[CHILDREN]!.y).toBeUndefined()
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

describe('边界情况', () => {
  test('null 值', () => {
    const store = createStore(null)
    expect(store()).toBe(null)
  })

  test('undefined 值', () => {
    const store = createStore(undefined)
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
  test('创建带初始值的 observer', () => {
    const observer = createObserver((prev) => prev + 1, 0)
    expect(observer[VALUE]).toBe(1)
  })

  test('创建不带初始值的 observer', () => {
    const observer = createObserver(() => 'hello')
    expect(observer[VALUE]).toBe('hello')
  })

  test('observer 函数接收前一个值', () => {
    const fn = vi.fn((prev: number | undefined) => (prev ?? 0) + 10)
    const observer = createObserver(fn, 5)
    expect(fn).toHaveBeenCalledWith(5)
    expect(observer[VALUE]).toBe(15)
  })

  test('observer 创建时立即执行', () => {
    const fn = vi.fn(() => 'executed')
    createObserver(fn)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})

describe('track', () => {
  test('无 ActiveObserver 时 track 不做任何操作', () => {
    const store = createStore(1)
    track(store)
    expect(store[OBSERVERS]).toBeUndefined()
  })

  test('track 将 observer 添加到 store 的 OBSERVERS 集合', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
      return 1
    })
    expect(store[OBSERVERS]).toBeDefined()
    expect(store[OBSERVERS]!.has(observer)).toBe(true)
  })

  test('track 将 store 添加到 observer 的 SIGNALS 集合', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
      return 1
    })
    expect(observer[SIGNALS]).toBeDefined()
    expect(observer[SIGNALS]!.has(store)).toBe(true)
  })

  test('track 递归追踪父节点', () => {
    const store = createStore({ a: { b: 1 } })
    const observer = createObserver(() => {
      store.a.b()
      return 1
    })
    expect(store[OBSERVERS]!.has(observer)).toBe(true)
    expect(store.a[OBSERVERS]!.has(observer)).toBe(true)
    expect(store.a.b[OBSERVERS]!.has(observer)).toBe(true)
  })
})

describe('trigger', () => {
  test('trigger 执行所有观察该 store 的 observer', () => {
    const store = createStore(1)
    let runCount = 0
    createObserver(() => {
      store()
      runCount++
      return runCount
    })
    expect(runCount).toBe(1)
    trigger(store)
    expect(runCount).toBe(2)
  })

  test('store 无 observer 时 trigger 不做任何操作', () => {
    const store = createStore(1)
    expect(() => trigger(store)).not.toThrow()
  })

  test('多个 observer 可以观察同一个 store', () => {
    const store = createStore(1)
    let count1 = 0
    let count2 = 0
    createObserver(() => {
      store()
      count1++
      return count1
    })
    createObserver(() => {
      store()
      count2++
      return count2
    })
    expect(count1).toBe(1)
    expect(count2).toBe(1)
    trigger(store)
    expect(count1).toBe(2)
    expect(count2).toBe(2)
  })
})

describe('cleanObserver', () => {
  test('clean 从所有追踪的 store 中移除 observer', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
      return 1
    })
    expect(store[OBSERVERS]!.has(observer)).toBe(true)
    cleanObserver(observer)
    expect(store[OBSERVERS]!.has(observer)).toBe(false)
  })

  test('clean 清空 observer 的 SIGNALS 集合', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
      return 1
    })
    expect(observer[SIGNALS]).toBeDefined()
    cleanObserver(observer)
    expect(observer[SIGNALS]).toBeUndefined()
  })

  test('clean 处理没有 sources 的 observer', () => {
    const observer = createObserver(() => 1)
    expect(() => cleanObserver(observer)).not.toThrow()
  })
})

describe('runObserver', () => {
  test('run 在执行前清理 observer', () => {
    const store1 = createStore(1)
    const store2 = createStore(2)
    let useStore1 = true
    const observer = createObserver(() => {
      if (useStore1) {
        store1()
      } else {
        store2()
      }
      return 1
    })
    expect(store1[OBSERVERS]!.has(observer)).toBe(true)
    expect(store2[OBSERVERS]).toBeUndefined()
    useStore1 = false
    runObserver(observer)
    expect(store1[OBSERVERS]!.has(observer)).toBe(false)
    expect(store2[OBSERVERS]!.has(observer)).toBe(true)
  })

  test('run 正确设置和恢复 ActiveObserver', () => {
    expect(ActiveObserver).toBe(null)
    let capturedObserver: unknown = null
    const observer = createObserver(() => {
      capturedObserver = ActiveObserver
      return 1
    })
    expect(capturedObserver).toBe(observer)
    expect(ActiveObserver).toBe(null)
  })

  test('run 用函数返回值更新 observer[VALUE]', () => {
    const observer = createObserver(
      (prev: number | undefined) => (prev ?? 0) + 1,
    )
    expect(observer[VALUE]).toBe(1)
    runObserver(observer)
    expect(observer[VALUE]).toBe(2)
    runObserver(observer)
    expect(observer[VALUE]).toBe(3)
  })

  test('嵌套 observer 执行时正确恢复 ActiveObserver', () => {
    const outerStore = createStore('outer')
    const innerStore = createStore('inner')
    let outerObserverRef: unknown = null
    let innerObserverRef: unknown = null

    const outerObserver = createObserver(() => {
      outerObserverRef = ActiveObserver
      outerStore()
      createObserver(() => {
        innerObserverRef = ActiveObserver
        innerStore()
        return 'inner'
      })
      return 'outer'
    })

    expect(outerObserverRef).toBe(outerObserver)
    expect(innerObserverRef).not.toBe(outerObserver)
    expect(ActiveObserver).toBe(null)
  })

  test('observer 抛出错误时正确恢复 ActiveObserver', () => {
    expect(ActiveObserver).toBe(null)
    expect(() => {
      createObserver(() => {
        throw new Error('test error')
      })
    }).toThrow('test error')
    expect(ActiveObserver).toBe(null)
  })
})

describe('Observer 与 Store 集成测试', () => {
  test('store setter 触发 observer 重新执行', () => {
    const store = createStore(1)
    let value = 0
    createObserver(() => {
      value = store()
      return value
    })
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
      return sum
    })
    expect(sum).toBe(3)
    expect(observer[SIGNALS]!.size).toBe(2)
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
    createObserver(() => {
      runCount++
      if (useStore1) {
        store1()
      } else {
        store2()
      }
      return runCount
    })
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
    createObserver(() => {
      value = store.a.b()
      return value
    })
    expect(value).toBe(1)
    store.a.b(10)
    expect(value).toBe(10)
  })

  test('更新父节点触发子节点 observer', () => {
    const store = createStore({ a: 1 })
    let value = 0
    createObserver(() => {
      value = store.a()
      return value
    })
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

  test('computed 懒计算 - 首次调用才执行', () => {
    const store = createStore(1)
    let computeCount = 0
    const doubled = createComputed(() => {
      computeCount++
      return store() * 2
    })
    expect(computeCount).toBe(0)
    doubled()
    expect(computeCount).toBe(1)
  })

  test('computed 缓存值 - 依赖未变时不重新计算', () => {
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

  test('computed 依赖变化时重新计算', () => {
    const store = createStore(1)
    const doubled = createComputed(() => store() * 2)
    expect(doubled()).toBe(2)
    store(5)
    expect(doubled()).toBe(10)
  })

  test('computed 可被 observer 追踪', () => {
    const store = createStore(1)
    const doubled = createComputed(() => store() * 2)
    let value = 0
    createObserver(() => {
      value = doubled()
      return value
    })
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
      return store() * 2 + (prev ?? 0)
    }, 100)
    expect(doubled()).toBe(102)
  })

  test('computed 值未变时不触发下游 observer', () => {
    const store = createStore(1)
    const isPositive = createComputed(() => store() > 0)
    let runCount = 0
    createObserver(() => {
      isPositive()
      runCount++
      return runCount
    })
    expect(runCount).toBe(1)
    store(2)
    expect(runCount).toBe(1)
    store(-1)
    expect(runCount).toBe(2)
  })

  test('computed 嵌套属性依赖', () => {
    const store = createStore({ user: { name: 'test', age: 20 } })
    const info = createComputed(
      () => `${store.user.name()} is ${store.user.age()}`,
    )
    expect(info()).toBe('test is 20')
    store.user.age(30)
    expect(info()).toBe('test is 30')
  })

  test('computed 循环依赖检测 - 自引用', () => {
    const computed: ReturnType<typeof createComputed<number>> = createComputed(
      () => computed() + 1,
    )
    expect(() => computed()).toThrow('Circular dependency detected in computed')
  })

  test('computed 循环依赖检测 - 间接引用', () => {
    const a: ReturnType<typeof createComputed<number>> = createComputed(
      () => b() + 1,
    )
    const b: ReturnType<typeof createComputed<number>> = createComputed(
      () => a() + 1,
    )
    expect(() => a()).toThrow('Circular dependency detected in computed')
  })
})
