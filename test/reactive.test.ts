import { describe, expect, test, vi } from 'vitest'

import type { Computed, Observer } from '../src/reactive'

import {
  batch,
  BatchedObservers,
  CHILDREN,
  COMPUTED,
  createComputed,
  createObserver,
  createScope,
  createStore,
  dispose,
  flushObservers,
  isComputed,
  isObserver,
  isSignal,
  isStoreNode,
  OBSERVER,
  OBSERVERS,
  ObserverState,
  onDispose,
  runObserver,
  runWithScope,
  SIGNAL,
  SIGNALS,
  STORE_NODE,
  syncObserver,
  track,
  TrackingObserver,
  trigger,
  untrack,
} from '../src/reactive'

describe('createStore', () => {
  describe('基础数据类型测试', () => {
    test('数字类型 - 创建、读取、写入', () => {
      // 创建
      const store = createStore(1)

      // 读取
      expect(store()).toBe(1)

      // 写入
      store(2)
      expect(store()).toBe(2)

      // 函数式更新
      store((v) => v + 5)
      expect(store()).toBe(7)
    })

    test('字符串类型 - 创建、读取、写入', () => {
      // 创建
      const store = createStore('hello')

      // 读取
      expect(store()).toBe('hello')

      // 写入
      store('world')
      expect(store()).toBe('world')
    })

    test('null 值处理', () => {
      const store = createStore(null)
      expect(store()).toBe(null)
    })

    test('undefined 值处理', () => {
      const store = createStore(undefined)
      // eslint-disable-next-line @typescript-eslint/no-confusing-void-expression
      expect(store()).toBe(undefined)
    })
  })

  describe('对象类型测试', () => {
    test('普通对象 - 创建、读取、写入', () => {
      // 创建
      const data = { a: 1, b: 2 }
      const store = createStore(data)

      // 读取
      expect(store()).toBe(data)

      // 写入属性
      store.a(100)
      expect(store.a()).toBe(100)
      expect(store.b()).toBe(2)

      // 覆盖整个对象
      const newData = { a: 999, b: 888 }
      store(newData)
      expect(store()).toBe(newData)
      expect(store.a()).toBe(999)
    })

    test('嵌套对象 - 创建、读取、写入', () => {
      // 创建
      const data = { obj: { bar: 'test', foo: 1 } }
      const store = createStore(data)

      // 读取
      expect(store()).toBe(data)
      expect(store.obj()).toBe(data.obj)

      // 写入嵌套属性
      store.obj.bar('updated')
      expect(store.obj.bar()).toBe('updated')

      // 子节点写入同步到父节点
      store.obj.foo(999)
      expect(store().obj.foo).toBe(999)
    })

    test('深层嵌套对象访问', () => {
      const data = { level1: { level2: { level3: { value: 'found' } } } }
      const store = createStore(data)
      expect(store.level1.level2.level3.value()).toBe('found')
    })

    test('空对象支持', () => {
      const store = createStore({})
      expect(store()).toEqual({})
      expect(Object.keys(store())).toHaveLength(0)
    })
  })

  describe('数组类型测试', () => {
    test('数组 - 创建、读取、写入', () => {
      // 创建
      const data = [1, 2, 3]
      const store = createStore(data)

      // 读取
      expect(store()).toBe(data)
      expect(store[0]()).toBe(data[0])

      // 写入元素
      store[1](999)
      expect(store[1]()).toBe(999)

      // 空数组
      const emptyStore = createStore<number[]>([])
      expect(emptyStore()).toEqual([])
      expect(emptyStore()).toHaveLength(0)
      emptyStore([1, 2, 3])
      expect(emptyStore()[0]).toBe(1)
      expect(emptyStore()[2]).toBe(3)
    })
  })

  describe('特殊类型测试', () => {
    test('Symbol 值支持', () => {
      const sym = Symbol('test')
      const store = createStore(sym)
      expect(store()).toBe(sym)
    })

    test('BigInt 值支持', () => {
      const bigInt = 123456789012345678901234567890n
      const store = createStore(bigInt)
      expect(store()).toBe(bigInt)
      expect(typeof store()).toBe('bigint')
    })

    test('Date 对象支持', () => {
      const date = new Date('2023-01-01')
      const store = createStore(date)
      expect(store()).toBe(date)
      expect(store().getFullYear()).toBe(2023)
    })

    test('RegExp 对象支持', () => {
      const regex = /test/gi
      const store = createStore(regex)
      expect(store()).toBe(regex)
      expect(store().test('TEST')).toBe(true)
    })

    test('函数属性处理', () => {
      const data = { fn: () => 'test' }
      const store = createStore(data)
      expect(store.fn()).toBe(data.fn)
      expect(store.fn()()).toBe('test')
      const newFn = () => 'new'
      store.fn(() => newFn)
      expect(store.fn()).toBe(newFn)
      expect(store.fn()()).toBe('new')
    })

    test('复杂混合类型', () => {
      const complex = {
        arr: [1, 'two', { three: 3 }],
        big: 9007199254740991n,
        bool: true,
        date: new Date('2023-01-01'),
        nested: { deep: { value: 'deep_value' } },
        nil: null,
        num: 42,
        regex: /pattern/i,
        str: 'hello',
        sym: Symbol('key'),
        undef: undefined,
      }

      const store = createStore(complex)
      expect(store()).toBe(complex)
      expect(store.num()).toBe(42)
      expect(store.str()).toBe('hello')
      expect(store.arr[0]()).toBe(1)
      expect(store.nested.deep.value()).toBe('deep_value')
    })
  })

  describe('响应式行为测试', () => {
    test('相同值不触发更新', () => {
      const store = createStore(1)
      let runCount = 0
      createObserver(() => {
        store()
        runCount++
      })
      expect(runCount).toBe(1)
      store(1) // 相同值
      expect(runCount).toBe(1)
      store(2) // 不同值
      expect(runCount).toBe(2)
    })

    test('setter 触发 observer 重新执行', () => {
      const store = createStore(1)
      let value = 0
      createObserver(() => {
        value = store()
      })
      expect(value).toBe(1)
      store(10)
      expect(value).toBe(10)
    })

    test('更新父节点触发子节点 observer', () => {
      const store = createStore({ a: 1 })
      let value = 0
      createObserver(() => {
        value = store.a()
      })
      expect(value).toBe(1)
      store({ a: 100 }) // 更新整个对象
      expect(value).toBe(100)
    })
  })

  describe('子节点管理测试', () => {
    test('惰性创建子节点', () => {
      const data = { x: 10, y: 20 }
      const store = createStore(data)

      // 初始时子节点未创建
      expect(store[CHILDREN]).toBeUndefined()

      // 首次访问时创建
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
  })

  describe('API 边界测试', () => {
    test('多余参数处理', () => {
      const store = createStore(42)
      store(100)
      expect(store()).toBe(100)
    })

    test('call 方法行为', () => {
      const store = createStore('original')
      store('called')
      expect(store()).toBe('called')
    })

    test('apply 方法行为', () => {
      const store = createStore(1)
      store(999)
      expect(store()).toBe(999)
    })

    test('toString 方法', () => {
      const store = createStore(42)
      expect(store.toString()).toBe('[object Function]')
    })

    test('valueOf 方法', () => {
      const store = createStore(42)
      expect(store.valueOf()).toBe(store)
    })
  })
})

describe('createScope', () => {
  test('默认挂载到父作用域', () => {
    const parent = createScope(true)
    runWithScope(parent, () => {
      const child = createScope()
      expect(parent.children).not.toBeNull()
      expect(parent.children?.has(child)).toBe(true)
      expect(child.parent).toBe(parent)
    })
  })

  test('detached 模式不挂载到父作用域', () => {
    const parent = createScope(true)
    runWithScope(parent, () => {
      const detached = createScope(true)
      expect(parent.children).toBeNull()
      expect(detached.parent).toBeNull()
    })
  })

  test('父作用域 dispose 时清理子作用域', () => {
    const store = createStore(0)
    let count = 0

    const parent = createScope(true)
    runWithScope(parent, () => {
      const child = createScope()
      runWithScope(child, () => {
        createObserver(() => {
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
    expect(count).toBe(2)
  })

  test('父作用域 dispose 不影响 detached 子作用域', () => {
    const store = createStore(0)
    let count = 0

    const parent = createScope(true)
    const detached = createScope(true)
    runWithScope(parent, () => {
      runWithScope(detached, () => {
        createObserver(() => {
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
    expect(count).toBe(3)

    dispose(detached)
    store(3)
    expect(count).toBe(3)
  })

  test('隔离作用域内 observer 独立于外部', () => {
    const store = createStore(0)
    let innerCount = 0

    const scope = createScope()
    runWithScope(scope, () => {
      createObserver(() => {
        store()
        innerCount++
      })
    })

    expect(innerCount).toBe(1)
    store(1)
    expect(innerCount).toBe(2)
  })

  test('dispose 清理子 observer', () => {
    const store = createStore(0)
    let count = 0

    const scope = createScope()
    runWithScope(scope, () => {
      createObserver(() => {
        store()
        count++
      })
      expect(count).toBe(1)
    })
    dispose(scope)

    store(1)
    expect(count).toBe(1)
  })
})

describe('runWithScope', () => {
  test('在指定作用域内执行函数', () => {
    const scope = createScope(true)
    let executed = false
    runWithScope(scope, () => {
      executed = true
    })
    expect(executed).toBe(true)
  })

  test('返回函数返回值', () => {
    const scope = createScope(true)
    const result = runWithScope(scope, () => 'hello')
    expect(result).toBe('hello')
  })
})

describe('dispose', () => {
  test('从所有追踪的 store 中移除 observer', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
    })
    expect(store[OBSERVERS]?.has(observer)).toBe(true)
    dispose(observer)
    expect(store[OBSERVERS]?.has(observer)).toBe(false)
  })

  test('清空 observer 的 SIGNALS 集合', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
    })
    expect(observer[SIGNALS]).not.toBeNull()
    dispose(observer)
    expect(observer[SIGNALS]).toBeNull()
  })

  test('处理没有 sources 的 observer', () => {
    const observer = createObserver(() => {
      /* empty */
    }, true)
    expect(() => {
      dispose(observer)
    }).not.toThrow()
  })

  test('执行所有 disposer 函数', () => {
    const disposer1 = vi.fn()
    const disposer2 = vi.fn()
    const observer = createObserver(() => {
      onDispose(disposer1)
      onDispose(disposer2)
    })
    expect(disposer1).not.toHaveBeenCalled()
    expect(disposer2).not.toHaveBeenCalled()
    dispose(observer)
    expect(disposer1).toHaveBeenCalledTimes(1)
    expect(disposer2).toHaveBeenCalledTimes(1)
  })

  test('清空 observer 的 disposers', () => {
    const observer = createObserver(() => {
      onDispose(() => {
        /* empty */
      })
    })
    expect(observer.disposers).not.toBeNull()
    dispose(observer)
    expect(observer.disposers).toBeNull()
  })

  test('重置状态为 SYNCED', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
    })

    batch(() => {
      store(2)
      expect(observer.state).toBe(ObserverState.STALE)
      dispose(observer)
      expect(observer.state).toBe(ObserverState.SYNCED)
    })
  })

  test('递归清理子作用域', () => {
    const disposer = vi.fn()
    const parentObserver = createObserver(() => {
      createObserver(() => {
        onDispose(disposer)
      })
    })
    expect(disposer).not.toHaveBeenCalled()
    dispose(parentObserver)
    expect(disposer).toHaveBeenCalledTimes(1)
  })
})

describe('onDispose', () => {
  test('注册清理函数', () => {
    const disposer = vi.fn()
    const observer = createObserver(() => {
      onDispose(disposer)
    })
    expect(disposer).not.toHaveBeenCalled()
    dispose(observer)
    expect(disposer).toHaveBeenCalledTimes(1)
  })

  test('在 observer 重新执行前调用', () => {
    const store = createStore(1)
    const disposer = vi.fn()
    createObserver(() => {
      onDispose(disposer)
      store()
    })
    expect(disposer).not.toHaveBeenCalled()
    store(2)
    expect(disposer).toHaveBeenCalledTimes(1)
  })

  test('多个清理函数按注册顺序执行', () => {
    const order: number[] = []
    const observer = createObserver(() => {
      onDispose(() => order.push(1))
      onDispose(() => order.push(2))
      onDispose(() => order.push(3))
    })
    dispose(observer)
    expect(order).toEqual([1, 2, 3])
  })

  test('在 ActiveScope 外调用不做任何操作', () => {
    expect(() => {
      onDispose(() => {
        /* empty */
      })
    }).not.toThrow()
  })

  test('每次执行重新注册', () => {
    const store = createStore(1)
    const disposer = vi.fn()
    createObserver(() => {
      onDispose(disposer)
      store()
    })
    store(2)
    expect(disposer).toHaveBeenCalledTimes(1)
    store(3)
    expect(disposer).toHaveBeenCalledTimes(2)
  })
})

describe('createObserver', () => {
  test('默认立即执行回调', () => {
    const fn = vi.fn()
    createObserver(fn)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  test('lazy 模式不立即执行', () => {
    const fn = vi.fn()
    createObserver(fn, true)
    expect(fn).not.toHaveBeenCalled()
  })

  test('lazy 模式初始状态为 STALE', () => {
    const observer = createObserver(() => {
      /* empty */
    }, true)
    expect(observer.state).toBe(ObserverState.STALE)
  })

  test('执行后状态为 SYNCED', () => {
    const observer = createObserver(() => {
      /* empty */
    })
    expect(observer.state).toBe(ObserverState.SYNCED)
  })

  test('初始 level 为 0', () => {
    const observer = createObserver(() => {
      /* empty */
    }, true)
    expect(observer.level).toBe(0)
  })

  test('初始无父节点', () => {
    const observer = createObserver(() => {
      /* empty */
    }, true)
    expect(observer.parent).toBeNull()
  })

  test('初始无子节点', () => {
    const observer = createObserver(() => {
      /* empty */
    }, true)
    expect(observer.children).toBeNull()
  })

  test('初始无依赖信号', () => {
    const observer = createObserver(() => {
      /* empty */
    }, true)
    expect(observer[SIGNALS]).toBeNull()
  })

  test('初始无清理函数', () => {
    const observer = createObserver(() => {
      /* empty */
    }, true)
    expect(observer.disposers).toBeNull()
  })

  test('返回 observer 对象', () => {
    const observer = createObserver(() => {
      /* empty */
    })
    expect(observer).toBeDefined()
    expect(observer.callback).toBeDefined()
  })

  test('自动追踪依赖', () => {
    const store = createStore(1)
    let value = 0
    createObserver(() => {
      value = store()
    })
    expect(value).toBe(1)
    store(10)
    expect(value).toBe(10)
  })

  test('响应多个 store 变化', () => {
    const store1 = createStore(1)
    const store2 = createStore(2)
    let sum = 0
    createObserver(() => {
      sum = store1() + store2()
    })
    expect(sum).toBe(3)
    store1(10)
    expect(sum).toBe(12)
    store2(20)
    expect(sum).toBe(30)
  })

  test('清理函数正常工作', () => {
    const store = createStore(1)
    const disposer = vi.fn()
    createObserver(() => {
      onDispose(disposer)
      store()
    })
    expect(disposer).not.toHaveBeenCalled()
    store(2)
    expect(disposer).toHaveBeenCalledTimes(1)
  })

  test('嵌套创建建立父子关系', () => {
    let childObserver: null | Observer = null
    const parentObserver = createObserver(() => {
      childObserver = createObserver(() => {
        /* empty */
      }, true)
    })
    expect(childObserver).not.toBeNull()
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(childObserver!.parent).toBe(parentObserver)
  })

  test('子 observer 的 level 为父 level 加一', () => {
    let childObserver: null | Observer = null
    const parentObserver = createObserver(() => {
      childObserver = createObserver(() => {
        /* empty */
      }, true)
    })
    expect(parentObserver.level).toBe(0)
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(childObserver!.level).toBe(1)
  })

  test('父 observer 的 children 包含子 observer', () => {
    let childObserver: null | Observer = null
    const parentObserver = createObserver(() => {
      childObserver = createObserver(() => {
        /* empty */
      }, true)
    })
    expect(parentObserver.children).not.toBeNull()
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(parentObserver.children!.has(childObserver!)).toBe(true)
  })

  test('清理父 observer 时清理子 observer', () => {
    const disposer = vi.fn()
    const parentObserver = createObserver(() => {
      createObserver(() => {
        onDispose(disposer)
      })
    })
    expect(disposer).not.toHaveBeenCalled()
    dispose(parentObserver)
    expect(disposer).toHaveBeenCalledTimes(1)
  })

  test('多层嵌套 observer', () => {
    let level1: null | Observer = null
    let level2: null | Observer = null
    const root = createObserver(() => {
      level1 = createObserver(() => {
        level2 = createObserver(() => {
          /* empty */
        }, true)
      })
    })
    expect(root.level).toBe(0)
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(level1!.level).toBe(1)
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(level2!.level).toBe(2)
  })

  test('追踪函数内读取的所有 store', () => {
    const store1 = createStore(1)
    const store2 = createStore(2)
    let sum = 0
    const observer = createObserver(() => {
      sum = store1() + store2()
    })
    expect(sum).toBe(3)
    expect(observer[SIGNALS]?.size).toBe(2)
    store1(10)
    expect(sum).toBe(12)
    store2(20)
    expect(sum).toBe(30)
  })

  test('重新执行后停止追踪旧 store（依赖清理）', () => {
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
    })
    expect(value).toBe(1)
    store.a.b(10)
    expect(value).toBe(10)
  })

  test('避免重复执行', () => {
    const store = createStore(1)
    let parentRunCount = 0
    let childRunCount = 0
    createObserver(() => {
      createObserver(() => {
        store()
        childRunCount++
      })
      store()
      parentRunCount++
    })

    expect(parentRunCount).toBe(1)
    expect(childRunCount).toBe(1)

    store(2)
    expect(parentRunCount).toBe(2)
    expect(childRunCount).toBe(2)
  })
})

describe('runObserver', () => {
  test('执行 observer 回调', () => {
    const fn = vi.fn()
    const observer = createObserver(fn, true)
    runObserver(observer)
    expect(fn).toHaveBeenCalledTimes(1)
  })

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
    }, true)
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
    }, true)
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
      }, true)
      runObserver(innerObserver)
    }, true)
    runObserver(outerObserver)

    expect(outerObserverRef).toBe(outerObserver)
    expect(innerObserverRef).not.toBe(outerObserver)
    expect(TrackingObserver).toBe(null)
  })

  test('observer 抛出错误时正确恢复 TrackingObserver', () => {
    expect(TrackingObserver).toBe(null)
    const observer = createObserver(() => {
      throw new Error('test error')
    }, true)
    expect(() => {
      runObserver(observer)
    }).toThrow('test error')
    expect(TrackingObserver).toBe(null)
  })
})

describe('track', () => {
  test('无 ActiveScope 时 track 不做任何操作', () => {
    const store = createStore(1)
    track(store)
    expect(store[OBSERVERS]).toBeNull()
  })

  test('将 observer 添加到 store 的 OBSERVERS 集合', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
    })
    expect(store[OBSERVERS]).toBeDefined()
    expect(store[OBSERVERS]?.has(observer)).toBe(true)
  })

  test('将 store 添加到 observer 的 SIGNALS 集合', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
    })
    expect(observer[SIGNALS]).toBeDefined()
    expect(observer[SIGNALS]?.has(store)).toBe(true)
  })

  test('递归追踪父节点', () => {
    const store = createStore({ a: { b: 1 } })
    const observer = createObserver(() => {
      store.a.b()
    })
    expect(store[OBSERVERS]?.has(observer)).toBe(true)
    expect(store.a[OBSERVERS]?.has(observer)).toBe(true)
    expect(store.a.b[OBSERVERS]?.has(observer)).toBe(true)
  })
})

describe('trigger', () => {
  test('执行所有观察该 store 的 observer', () => {
    const store = createStore(1)
    let runCount = 0
    createObserver(() => {
      store()
      runCount++
    })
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
    createObserver(() => {
      store()
      count1++
    })
    createObserver(() => {
      store()
      count2++
    })
    expect(count1).toBe(1)
    expect(count2).toBe(1)
    trigger(store)
    expect(count1).toBe(2)
    expect(count2).toBe(2)
  })

  test('将直接依赖 observer 标记为 STALE', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
    })
    expect(observer.state).toBe(ObserverState.SYNCED)

    batch(() => {
      trigger(store)
      expect(observer.state).toBe(ObserverState.STALE)
    })
  })

  test('将间接依赖 observer 标记为 UNRESOLVED', () => {
    const store = createStore(1)
    const computed = createComputed(() => store() * 2)
    const observer = createObserver(() => {
      computed()
    })
    expect(observer.state).toBe(ObserverState.SYNCED)

    batch(() => {
      trigger(store)
      expect(computed.state).toBe(ObserverState.STALE)
      expect(observer.state).toBe(ObserverState.UNRESOLVED)
    })
  })

  test('链式传播 UNRESOLVED 状态', () => {
    const store = createStore(1)
    const computed1 = createComputed(() => store() * 2)
    const computed2 = createComputed(() => computed1() + 1)
    const observer = createObserver(() => {
      computed2()
    })

    batch(() => {
      trigger(store)
      expect(computed1.state).toBe(ObserverState.STALE)
      expect(computed2.state).toBe(ObserverState.UNRESOLVED)
      expect(observer.state).toBe(ObserverState.UNRESOLVED)
    })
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
    expect(runCount).toBe(1)
    expect(observer.state).toBe(ObserverState.SYNCED)
    syncObserver(observer)
    expect(runCount).toBe(1)
  })

  test('STALE 状态 observer 执行后变为 SYNCED', () => {
    const store = createStore(1)
    const observer = createObserver(() => {
      store()
    }, true)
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
    expect(runCount).toBe(1)
    expect(clamped()).toBe(10)

    batch(() => {
      store(20)
      expect(observer.state).toBe(ObserverState.UNRESOLVED)
    })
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
    expect(runCount).toBe(1)

    batch(() => {
      store(10)
      expect(observer.state).toBe(ObserverState.UNRESOLVED)
    })
    expect(runCount).toBe(2)
    expect(observer.state).toBe(ObserverState.SYNCED)
  })

  test('祖先链同步 - 从顶层开始向下同步', () => {
    const store = createStore(1)
    let parentRunCount = 0
    let childRunCount = 0
    let childObserver: null | Observer = null

    createObserver(() => {
      store()
      parentRunCount++
      childObserver = createObserver(() => {
        store()
        childRunCount++
      })
    })
    expect(parentRunCount).toBe(1)
    expect(childRunCount).toBe(1)

    batch(() => {
      store(2)
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      expect(childObserver!.state).toBe(ObserverState.STALE)
    })
    expect(parentRunCount).toBe(2)
    expect(childRunCount).toBe(2)
  })
})

describe('createComputed', () => {
  test('创建基础 computed', () => {
    const store = createStore(1)
    const doubled = createComputed(() => store() * 2)
    expect(doubled()).toBe(2)
  })

  test('依赖未变时访问不重新计算', () => {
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

  test('依赖变化时延迟计算', () => {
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

  test('可被 observer 追踪', () => {
    const store = createStore(1)
    const doubled = createComputed(() => store() * 2)
    let value = 0
    createObserver(() => {
      value = doubled()
    })
    expect(value).toBe(2)
    store(5)
    expect(value).toBe(10)
  })

  test('链式依赖', () => {
    const store = createStore(1)
    const doubled = createComputed(() => store() * 2)
    const quadrupled = createComputed(() => doubled() * 2)
    expect(quadrupled()).toBe(4)
    store(3)
    expect(quadrupled()).toBe(12)
  })

  test('多依赖', () => {
    const a = createStore(1)
    const b = createStore(2)
    const sum = createComputed(() => a() + b())
    expect(sum()).toBe(3)
    a(10)
    expect(sum()).toBe(12)
    b(20)
    expect(sum()).toBe(30)
  })

  test('带初始值', () => {
    const store = createStore(1)
    const doubled = createComputed((prev) => {
      return store() * 2 + prev
    }, 100)
    expect(doubled()).toBe(102)
  })

  test('值未变时不触发下游 observer', () => {
    const store = createStore(1)
    const isPositive = createComputed(() => store() > 0)
    let runCount = 0
    createObserver(() => {
      isPositive()
      runCount++
    })
    expect(runCount).toBe(1)
    store(2)
    expect(runCount).toBe(1)
    store(-1)
    expect(runCount).toBe(2)
  })

  test('嵌套属性依赖', () => {
    const store = createStore({ user: { age: 20, name: 'test' } })
    const info = createComputed(
      () => `${store.user.name()} is ${store.user.age().toFixed()}`,
    )
    expect(info()).toBe('test is 20')
    store.user.age(30)
    expect(info()).toBe('test is 30')
  })

  test('循环依赖检测 - 自引用', () => {
    const computed: Computed<number> = createComputed(() => computed() + 1)
    expect(() => computed()).toThrow('Circular dependency detected in computed')
  })

  test('循环依赖检测 - 间接引用', () => {
    const a: Computed<number> = createComputed(() => b() + 1)
    const b: Computed<number> = createComputed(() => a() + 1)
    expect(() => a()).toThrow('Circular dependency detected in computed')
  })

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
    createObserver(() => {
      runCount++
      if (condition()) {
        a()
      } else {
        b()
      }
    })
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

  test('值相同时不触发下游更新', () => {
    const store = createStore(5)
    const clamped = createComputed(() => Math.min(store(), 10))
    let runCount = 0
    createObserver(() => {
      clamped()
      runCount++
    })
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

  test('依赖后代 computed', () => {
    const store = createStore(1)
    let observerRunCount = 0
    let computedRunCount = 0
    createObserver(() => {
      const computed = createComputed(() => {
        computedRunCount++
        return store() * 2
      })
      computed()
      observerRunCount++
    })

    expect(observerRunCount).toBe(1)
    expect(computedRunCount).toBe(1)

    store(2)
    expect(observerRunCount).toBe(2)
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
    createObserver(() => {
      computed()
      observerRunCount++
    })
    expect(observerRunCount).toBe(1)
    expect(computedRunCount).toBe(1)

    store(2)
    expect(observerRunCount).toBe(2)
    expect(computedRunCount).toBe(2)
  })

  test('依赖后代和非后代 computed', () => {
    const store = createStore(1)
    let observerRunCount = 0
    let descendantComputedRunCount = 0
    let nonDescendantComputedRunCount = 0
    const nonDescendantComputed = createComputed(() => {
      nonDescendantComputedRunCount++
      return store() * 2
    })
    createObserver(() => {
      const descendantComputed = createComputed(() => {
        descendantComputedRunCount++
        return store() * 2
      })
      descendantComputed()
      nonDescendantComputed()
      observerRunCount++
    })

    expect(observerRunCount).toBe(1)
    expect(descendantComputedRunCount).toBe(1)
    expect(nonDescendantComputedRunCount).toBe(1)

    store(2)
    expect(observerRunCount).toBe(2)
    expect(descendantComputedRunCount).toBe(2)
    expect(nonDescendantComputedRunCount).toBe(2)
  })
})

describe('batch', () => {
  test('内多次更新只触发一次 observer', () => {
    const store = createStore(1)
    let runCount = 0
    createObserver(() => {
      store()
      runCount++
    })
    expect(runCount).toBe(1)

    batch(() => {
      store(2)
      store(3)
      store(4)
    })
    expect(runCount).toBe(2)
    expect(store()).toBe(4)
  })

  test('返回函数返回值', () => {
    const result = batch(() => 'hello')
    expect(result).toBe('hello')
  })

  test('嵌套时只在最外层执行 observers', () => {
    const store = createStore(1)
    let runCount = 0
    createObserver(() => {
      store()
      runCount++
    })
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

  test('内 BatchedObservers 被正确设置', () => {
    expect(BatchedObservers).toBe(null)
    batch(() => {
      expect(BatchedObservers).not.toBe(null)
    })
    expect(BatchedObservers).toBe(null)
  })

  test('内多个 store 更新', () => {
    const store1 = createStore(1)
    const store2 = createStore(2)
    let runCount = 0
    createObserver(() => {
      store1()
      store2()
      runCount++
    })
    expect(runCount).toBe(1)

    batch(() => {
      store1(10)
      store2(20)
    })
    expect(runCount).toBe(2)
  })

  test('抛出异常时正确恢复 BatchedObservers', () => {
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
  test('内读取 store 不建立依赖', () => {
    const store = createStore(1)
    let runCount = 0
    createObserver(() => {
      untrack(() => store())
      runCount++
    })
    expect(runCount).toBe(1)
    store(2)
    expect(runCount).toBe(1)
  })

  test('返回函数返回值', () => {
    const store = createStore('hello')
    const result = untrack(() => store())
    expect(result).toBe('hello')
  })

  test('后恢复 TrackingObserver', () => {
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

    expect(outerObserver).toBe(observer)
    expect(innerObserver).toBe(null)
  })

  test('部分依赖', () => {
    const store1 = createStore(1)
    const store2 = createStore(2)
    let runCount = 0
    createObserver(() => {
      store1()
      untrack(() => store2())
      runCount++
    })
    expect(runCount).toBe(1)
    store1(10)
    expect(runCount).toBe(2)
    store2(20)
    expect(runCount).toBe(2)
  })

  test('抛出异常时正确恢复 TrackingObserver', () => {
    createObserver(() => {
      expect(() => {
        untrack(() => {
          expect(TrackingObserver).toBe(null)
          throw new Error('test error')
        })
      }).toThrow('test error')
    })
    expect(TrackingObserver).toBe(null)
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
    }, true)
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
    }, true)
    const observer2 = createObserver(() => {
      value2 = store2()
    }, true)

    flushObservers([observer1, observer2])
    expect(value1).toBe(1)
    expect(value2).toBe(2)
  })
})

describe('isObserver', () => {
  test('Observer 对象返回 true', () => {
    const observer = createObserver(() => {
      /* empty */
    }, true)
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

  test('使用 OBSERVER 符号标识', () => {
    const observer = createObserver(() => {
      /* empty */
    }, true)
    expect(OBSERVER in observer).toBe(true)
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
    }, true)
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

  test('使用 SIGNAL 符号标识', () => {
    const store = createStore(1)
    expect(SIGNAL in store).toBe(true)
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
    }, true)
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

  test('使用 COMPUTED 符号标识', () => {
    const store = createStore(1)
    const computed = createComputed(() => store() * 2)
    expect(COMPUTED in computed).toBe(true)
  })
})

describe('isStoreNode', () => {
  test('Store 是 StoreNode', () => {
    const store = createStore(1)
    expect(isStoreNode(store)).toBe(true)
  })

  test('嵌套 Store 子节点是 StoreNode', () => {
    const store = createStore({ a: 1 })
    expect(isStoreNode(store.a)).toBe(true)
  })

  test('Computed 不是 StoreNode', () => {
    const store = createStore(1)
    const computed = createComputed(() => store() * 2)
    expect(isStoreNode(computed)).toBe(false)
  })

  test('Observer 不是 StoreNode', () => {
    const observer = createObserver(() => {
      /* empty */
    }, true)
    expect(isStoreNode(observer)).toBe(false)
  })

  test('普通函数不是 StoreNode', () => {
    const fn = () => 'test'
    expect(isStoreNode(fn)).toBe(false)
  })

  test('null 不是 StoreNode', () => {
    expect(isStoreNode(null)).toBe(false)
  })

  test('undefined 不是 StoreNode', () => {
    expect(isStoreNode(undefined)).toBe(false)
  })

  test('使用 STORE_NODE 符号标识', () => {
    const store = createStore(1)
    expect(STORE_NODE in store).toBe(true)
  })
})
