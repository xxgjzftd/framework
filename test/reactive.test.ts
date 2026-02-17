import { afterEach, describe, expect, test, vi } from 'vitest'

import type { Computed, Observer, Scope } from '../src/reactive'

import {
  batch,
  createComputed,
  createObserver,
  createScope,
  createStore,
  dispose,
  isComputed,
  isObserver,
  isSignal,
  isStoreNode,
  ObserverState,
  onDispose,
  peek,
  runObserver,
  runWithScope,
  syncObserver,
  track,
  trigger,
  untrack,
  watch,
} from '../src/reactive'

afterEach(() => {
  vi.restoreAllMocks()
})

function createReactiveSamples() {
  const store = createStore({ a: 1 })
  const child = store.a
  const computed = createComputed(() => store.a() * 2)
  const observer = createObserver(() => {
    store.a()
  }, true)

  return { child, computed, observer, store }
}

const nonReactiveValues: [string, unknown][] = [
  ['null', null],
  ['undefined', undefined],
  ['普通对象', { foo: 'bar' }],
  ['普通函数', () => 'test'],
  ['原始值', 42],
]

describe('createStore', () => {
  describe('核心路径', () => {
    test('在初始化 store 后，读取应返回初始值', () => {
      const source = { a: 1 }
      const store = createStore(source)

      expect(store()).toBe(source)
    })

    test('在写入新值后，读取应返回更新值', () => {
      const store = createStore(1)

      store(2)

      expect(store()).toBe(2)
    })

    test('在使用函数式 setter 后，值应基于旧值更新', () => {
      const store = createStore(10)

      store((prev) => prev * 2)

      expect(store()).toBe(20)
    })

    test('在对象属性读取时，getter 应返回对应属性值', () => {
      const store = createStore({ a: 1, b: 2 })

      expect(store.a()).toBe(1)
      expect(store.b()).toBe(2)
    })

    test('在对象属性写入时，仅目标属性应被更新', () => {
      const store = createStore({ a: 1, b: 2 })

      store.a(100)

      expect(store.a()).toBe(100)
      expect(store.b()).toBe(2)
    })

    test('在数组索引读取时，getter 应返回对应元素', () => {
      const store = createStore([1, 2, 3])

      expect(store[0]()).toBe(1)
      expect(store[1]()).toBe(2)
    })

    test('在数组索引写入时，仅目标索引应被更新', () => {
      const store = createStore([1, 2, 3])

      store[1](999)

      expect(store[0]()).toBe(1)
      expect(store[1]()).toBe(999)
      expect(store[2]()).toBe(3)
    })

    test('在替换父对象后，子路径读取应反映新数据', () => {
      const store = createStore({ a: 1 })
      let value = 0

      createObserver(() => {
        value = store.a()
      })

      expect(value).toBe(1)

      store({ a: 100 })

      expect(value).toBe(100)
    })

    test('在更新子路径后，根对象读取应反映更新结果', () => {
      const store = createStore({ obj: { bar: 1 } })

      store.obj.bar(999)

      expect(store().obj.bar).toBe(999)
    })

    test('在读取深层嵌套路径时，应返回对应值', () => {
      const store = createStore({
        level1: { level2: { level3: { value: 'ok' } } },
      })

      expect(store.level1.level2.level3.value()).toBe('ok')
    })

    test('在写入相同值时，依赖观察者应不重新执行', () => {
      const store = createStore(1)
      let runCount = 0

      createObserver(() => {
        store()
        runCount++
      })

      expect(runCount).toBe(1)

      store(1)

      expect(runCount).toBe(1)
    })

    test('在使用自定义 equals 时，写入语义等值结果应不触发更新', () => {
      const store = createStore(
        { count: 1 },
        { equals: (prev, next) => prev.count === next.count },
      )
      let runCount = 0

      createObserver(() => {
        store()
        runCount++
      })

      expect(runCount).toBe(1)

      store({ count: 1 })
      expect(runCount).toBe(1)

      store({ count: 2 })
      expect(runCount).toBe(2)
    })

    test('在配置根节点 equals 时，子路径写入仍应使用默认比较语义', () => {
      const store = createStore(
        { nested: { value: 1 } },
        { equals: () => true },
      )
      let runCount = 0

      createObserver(() => {
        store.nested.value()
        runCount++
      })

      expect(runCount).toBe(1)

      store.nested.value(2)

      expect(runCount).toBe(2)
      expect(store.nested.value()).toBe(2)
    })

    test('在写入不同值时，依赖观察者应重新执行', () => {
      const store = createStore(1)
      let runCount = 0

      createObserver(() => {
        store()
        runCount++
      })

      expect(runCount).toBe(1)

      store(2)

      expect(runCount).toBe(2)
    })
  })

  describe('边界条件', () => {
    test('在初值为 null 时，读取应返回 null', () => {
      const store = createStore<null>(null)

      expect(store()).toBe(null)
    })

    test('在初值为 undefined 时，读取应返回 undefined', () => {
      const store = createStore<undefined>(undefined)

      // eslint-disable-next-line @typescript-eslint/no-confusing-void-expression
      expect(store()).toBe(undefined)
    })

    test('在初值为空对象时，读取应保持空结构', () => {
      const store = createStore({})

      expect(store()).toEqual({})
      expect(Object.keys(store())).toHaveLength(0)
    })

    test('在初值为空数组时，读取应保持空结构', () => {
      const store = createStore<number[]>([])

      expect(store()).toEqual([])
      expect(store().length).toBe(0)
    })

    test('在初值为 NaN 时，读取应返回 NaN', () => {
      const store = createStore(Number.NaN)

      expect(store()).toBeNaN()
    })

    test('在连续写入 NaN 时，默认 Object.is 语义下不应触发更新', () => {
      const store = createStore(Number.NaN)
      let runCount = 0

      createObserver(() => {
        store()
        runCount++
      })

      expect(runCount).toBe(1)

      store(Number.NaN)

      expect(runCount).toBe(1)
    })

    test('在 -0 与 0 互相写入时，默认 Object.is 语义下应视为变化', () => {
      const store = createStore(-0)
      let runCount = 0

      createObserver(() => {
        store()
        runCount++
      })

      expect(runCount).toBe(1)

      store(0)

      expect(runCount).toBe(2)
    })

    test('在初值为 Infinity 时，读取应返回 Infinity', () => {
      const store = createStore(Infinity)

      expect(store()).toBe(Infinity)
    })

    test('在初值为 -Infinity 时，读取应返回 -Infinity', () => {
      const store = createStore(-Infinity)

      expect(store()).toBe(-Infinity)
    })

    test('在初值为 Symbol 时，读取应返回同一引用', () => {
      const value = Symbol('x')
      const store = createStore(value)

      expect(store()).toBe(value)
    })

    test('在初值为 BigInt 时，读取应返回同一值', () => {
      const value = 1n
      const store = createStore(value)

      expect(store()).toBe(value)
    })

    test('在初值为 Date 时，读取应返回同一引用', () => {
      const value = new Date()
      const store = createStore(value)

      expect(store()).toBe(value)
    })

    test('在初值为 RegExp 时，读取应返回同一引用', () => {
      const value = /abc/
      const store = createStore(value)

      expect(store()).toBe(value)
    })

    test('在初值为 Function 时，读取应返回同一引用', () => {
      const value = () => 1
      const store = createStore(value)

      expect(store()).toBe(value)
    })
  })

  describe('回归用例', () => {
    test('在替换父对象后，旧子节点引用读取应保持旧快照语义', () => {
      const store = createStore({ obj: { bar: 1 } })
      const oldBar = store.obj.bar

      const snapshot = oldBar()
      store.obj({ bar: 2 })

      expect(snapshot).toBe(1)
      expect(store.obj.bar()).toBe(2)
    })
  })
})

describe('createComputed', () => {
  describe('核心路径', () => {
    test('在首次未读取前，getter 应保持惰性不执行', () => {
      const source = createStore(1)
      let computeCount = 0

      createComputed(() => {
        computeCount++
        return source() * 2
      })

      expect(computeCount).toBe(0)
    })

    test('在首次读取时，computed 应返回计算结果', () => {
      const source = createStore(1)
      const doubled = createComputed(() => source() * 2)

      expect(doubled()).toBe(2)
    })

    test('在依赖未变化时，重复读取应命中缓存', () => {
      const source = createStore(1)
      let computeCount = 0
      const doubled = createComputed(() => {
        computeCount++
        return source() * 2
      })

      expect(doubled()).toBe(2)
      expect(doubled()).toBe(2)
      expect(computeCount).toBe(1)
    })

    test('在依赖变化但未读取前，computed 应延迟到读取时重算', () => {
      const source = createStore(1)
      let computeCount = 0
      const doubled = createComputed(() => {
        computeCount++
        return source() * 2
      })

      expect(doubled()).toBe(2)
      expect(computeCount).toBe(1)

      source(2)

      expect(computeCount).toBe(1)
      expect(doubled()).toBe(4)
      expect(computeCount).toBe(2)
    })

    test('在 observer 依赖 computed 时，源变化应驱动 observer 更新', () => {
      const source = createStore(1)
      const doubled = createComputed(() => source() * 2)
      let value = 0

      createObserver(() => {
        value = doubled()
      })

      expect(value).toBe(2)

      source(5)

      expect(value).toBe(10)
    })

    test('在多依赖场景下，任一依赖变化应得到正确结果', () => {
      const a = createStore(1)
      const b = createStore(2)
      const sum = createComputed(() => a() + b())

      expect(sum()).toBe(3)

      a(10)
      expect(sum()).toBe(12)

      b(20)
      expect(sum()).toBe(30)
    })

    test('在链式 computed 场景下，上游变化应正确传导', () => {
      const source = createStore(1)
      const doubled = createComputed(() => source() * 2)
      const quadrupled = createComputed(() => doubled() * 2)

      expect(quadrupled()).toBe(4)

      source(3)

      expect(quadrupled()).toBe(12)
    })

    test('在菱形依赖场景下，结果应保持正确', () => {
      const source = createStore(1)
      const left = createComputed(() => source() + 1)
      const right = createComputed(() => source() + 2)
      const top = createComputed(() => left() + right())

      expect(top()).toBe(5)

      source(10)

      expect(top()).toBe(23)
    })

    test('在提供初始值时，getter 应基于上一次值计算', () => {
      const source = createStore(1)
      const accumulated = createComputed((prev) => source() * 2 + prev, 100)

      expect(accumulated()).toBe(102)
    })

    test('在提供自定义 equals 时，computed 应按自定义语义决定是否触发下游', () => {
      const source = createStore(1)
      const parity = createComputed(
        () => ({ value: source() % 2 }),
        undefined,
        { equals: (prev, next) => prev.value === next.value },
      )
      let runCount = 0

      createObserver(() => {
        parity()
        runCount++
      })

      expect(runCount).toBe(1)

      source(3)
      expect(runCount).toBe(1)

      source(2)
      expect(runCount).toBe(2)
    })
  })

  describe('边界条件', () => {
    test('在依赖嵌套路径时，路径变化应触发重算', () => {
      const store = createStore({ user: { age: 20, name: 'test' } })
      const info = createComputed(
        () => `${store.user.name()} is ${store.user.age().toFixed()}`,
      )

      expect(info()).toBe('test is 20')

      store.user.age(30)

      expect(info()).toBe('test is 30')
    })
  })

  describe('异常路径', () => {
    test('在自循环依赖时，读取应抛出循环依赖错误', () => {
      let computed!: Computed<number>
      // eslint-disable-next-line prefer-const
      computed = createComputed(() => computed() + 1)

      expect(() => computed()).toThrow(
        'Circular dependency detected in computed',
      )
    })

    test('在间接循环依赖时，读取应抛出循环依赖错误', () => {
      let a!: Computed<number>
      // eslint-disable-next-line prefer-const
      let b!: Computed<number>

      // eslint-disable-next-line prefer-const
      a = createComputed(() => b() + 1)
      b = createComputed(() => a() + 1)

      expect(() => a()).toThrow('Circular dependency detected in computed')
    })
  })

  describe('回归用例', () => {
    test('在 computed 输出稳定为 NaN 时，默认 Object.is 语义下下游不应重跑', () => {
      const source = createStore(1)
      const nanValue = createComputed(() => {
        source()
        return Number.NaN
      })
      let runCount = 0

      createObserver(() => {
        nanValue()
        runCount++
      })

      expect(runCount).toBe(1)

      source(2)

      expect(runCount).toBe(1)
    })

    test('在 computed 输出不变时，下游 observer 应不重新执行', () => {
      const source = createStore(1)
      const isPositive = createComputed(() => source() > 0)
      let runCount = 0

      createObserver(() => {
        isPositive()
        runCount++
      })

      expect(runCount).toBe(1)

      source(2)

      expect(runCount).toBe(1)

      source(-1)

      expect(runCount).toBe(2)
    })

    test('在条件依赖切换后，旧分支变化应不再触发下游更新', () => {
      const condition = createStore(true)
      const a = createStore(1)
      const b = createStore(2)
      const selected = createComputed(() => (condition() ? a() : b()))
      let runCount = 0

      createObserver(() => {
        selected()
        runCount++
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

    test('在后代与非后代 computed 混合依赖下，更新次数应保持稳定', () => {
      const source = createStore(1)
      let observerRunCount = 0
      let descendantComputedRunCount = 0
      let nonDescendantComputedRunCount = 0

      const nonDescendantComputed = createComputed(() => {
        nonDescendantComputedRunCount++
        return source() * 2
      })

      createObserver(() => {
        const descendantComputed = createComputed(() => {
          descendantComputedRunCount++
          return source() * 2
        })

        descendantComputed()
        nonDescendantComputed()
        observerRunCount++
      })

      expect(observerRunCount).toBe(1)
      expect(descendantComputedRunCount).toBe(1)
      expect(nonDescendantComputedRunCount).toBe(1)

      source(2)

      expect(observerRunCount).toBe(2)
      expect(descendantComputedRunCount).toBe(2)
      expect(nonDescendantComputedRunCount).toBe(2)
    })
  })
})

describe('createObserver', () => {
  describe('核心路径', () => {
    test('在默认模式下，创建 observer 应立即执行回调', () => {
      const callback = vi.fn()

      createObserver(callback)

      expect(callback).toHaveBeenCalledTimes(1)
    })

    test('在 lazy 模式下，创建 observer 应不立即执行回调', () => {
      const callback = vi.fn()

      createObserver(callback, true)

      expect(callback).not.toHaveBeenCalled()
    })

    test('在 observer 读取单个 store 时，store 变化应触发重跑', () => {
      const store = createStore(1)
      let value = 0

      createObserver(() => {
        value = store()
      })

      expect(value).toBe(1)

      store(10)

      expect(value).toBe(10)
    })

    test('在 observer 读取多个 store 时，任一 store 变化都应触发重跑', () => {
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
  })

  describe('异常路径', () => {
    test('在回调抛出异常时，创建 observer 应向外抛错', () => {
      expect(() => {
        createObserver(() => {
          throw new Error('observer error')
        })
      }).toThrow('observer error')
    })
  })

  describe('回归用例', () => {
    test('在依赖切换后，旧依赖变化应不再触发 observer', () => {
      const a = createStore(1)
      const b = createStore(2)
      const useA = createStore(true)
      let runCount = 0

      createObserver(() => {
        runCount++
        if (useA()) {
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

      useA(false)
      expect(runCount).toBe(3)

      a(100)
      expect(runCount).toBe(3)

      b(200)
      expect(runCount).toBe(4)
    })

    test('在 observer 重跑前，已注册清理函数应先执行', () => {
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

    test('在 observer 多次重跑时，每轮都应重新注册并执行清理函数', () => {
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

    test('在 observer 执行中写回自身依赖时，重跑应延后以避免同步重入', () => {
      const source = createStore(0)
      let running = false
      let reentered = false
      let runCount = 0

      const observer = createObserver(() => {
        if (running) {
          reentered = true
        }

        running = true
        const value = source()
        runCount++

        if (value < 1) {
          source(value + 1)
        }

        running = false
      }, true)

      expect(() => {
        runObserver(observer)
      }).not.toThrow()

      expect(reentered).toBe(false)
      expect(runCount).toBe(2)
      expect(source()).toBe(1)
    })

    test('在嵌套 observer 读取同一依赖时，单次更新应保持一次级联重跑', () => {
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
})

describe('runObserver', () => {
  describe('核心路径', () => {
    test('在执行 lazy observer 时，runObserver 应触发回调执行', () => {
      const callback = vi.fn()
      const observer = createObserver(callback, true)

      runObserver(observer)

      expect(callback).toHaveBeenCalledTimes(1)
    })

    test('在依赖值变化后再次执行时，runObserver 应读取到最新值', () => {
      const source = createStore(1)
      let value = 0
      const observer = createObserver(() => {
        value = source()
      }, true)

      runObserver(observer)
      expect(value).toBe(1)

      source(10)
      runObserver(observer)

      expect(value).toBe(10)
    })
  })

  describe('边界条件', () => {
    test('在回调无依赖时，runObserver 应可重复调用且不抛错', () => {
      const callback = vi.fn()
      const observer = createObserver(callback, true)

      expect(() => {
        runObserver(observer)
        runObserver(observer)
      }).not.toThrow()

      expect(callback).toHaveBeenCalledTimes(2)
    })
  })

  describe('异常路径', () => {
    test('在回调抛出异常时，runObserver 应向外抛错', () => {
      const observer = createObserver(() => {
        throw new Error('run observer error')
      }, true)

      expect(() => {
        runObserver(observer)
      }).toThrow('run observer error')
    })
  })

  describe('回归用例', () => {
    test('在手动重跑切换依赖后，旧依赖变化应不再触发 observer', () => {
      const a = createStore(1)
      const b = createStore(2)
      let useA = true
      let runCount = 0

      const observer = createObserver(() => {
        runCount++
        if (useA) {
          a()
        } else {
          b()
        }
      }, true)

      runObserver(observer)
      expect(runCount).toBe(1)

      a(10)
      expect(runCount).toBe(2)

      useA = false
      runObserver(observer)
      expect(runCount).toBe(3)

      a(20)
      expect(runCount).toBe(3)

      b(100)
      expect(runCount).toBe(4)
    })

    test('在 runObserver 回调内触发其它 observer 时，应在当前回调结束后再执行', () => {
      const source = createStore(0)
      const target = createStore(0)
      const order: string[] = []

      createObserver(() => {
        order.push('downstream')
        target()
      })

      order.length = 0

      const observer = createObserver(() => {
        order.push('current:start')
        source()
        target((prev) => prev + 1)
        order.push('current:end')
      }, true)

      runObserver(observer)

      expect(order).toEqual(['current:start', 'current:end', 'downstream'])
    })

    test('在父作用域下手动 runObserver 时，observer 不应从父 children 中解绑', () => {
      const source = createStore(0)
      const parent = createScope(true)
      let observer!: Observer

      runWithScope(parent, () => {
        observer = createObserver(() => {
          source()
        }, true)
      })

      expect(parent.children?.has(observer) ?? false).toBe(true)

      runObserver(observer)

      expect(parent.children?.has(observer) ?? false).toBe(true)
    })
  })
})

describe('createScope', () => {
  describe('核心路径', () => {
    test('在独立作用域内创建 observer 时，作用域销毁前后应体现生命周期差异', () => {
      const source = createStore(0)
      let runCount = 0
      const scope = createScope(true)

      runWithScope(scope, () => {
        createObserver(() => {
          source()
          runCount++
        })
      })

      expect(runCount).toBe(1)

      source(1)
      expect(runCount).toBe(2)

      dispose(scope)

      source(2)
      expect(runCount).toBe(2)
    })

    test('在父作用域内创建子作用域时，销毁父作用域应递归停止子作用域观察者', () => {
      const source = createStore(0)
      let runCount = 0
      const parent = createScope(true)

      runWithScope(parent, () => {
        const child = createScope()

        runWithScope(child, () => {
          createObserver(() => {
            source()
            runCount++
          })
        })
      })

      expect(runCount).toBe(1)

      source(1)
      expect(runCount).toBe(2)

      dispose(parent)

      source(2)
      expect(runCount).toBe(2)
    })

    test('在 detached 子作用域下，销毁父作用域应不影响 detached 作用域观察者', () => {
      const source = createStore(0)
      let runCount = 0
      const parent = createScope(true)
      const detached = createScope(true)

      runWithScope(parent, () => {
        runWithScope(detached, () => {
          createObserver(() => {
            source()
            runCount++
          })
        })
      })

      expect(runCount).toBe(1)

      dispose(parent)

      source(1)
      expect(runCount).toBe(2)

      dispose(detached)

      source(2)
      expect(runCount).toBe(2)
    })
  })
})

describe('runWithScope', () => {
  describe('核心路径', () => {
    test('在指定作用域执行回调时，回调应被执行', () => {
      const scope = createScope(true)
      let executed = false

      runWithScope(scope, () => {
        executed = true
      })

      expect(executed).toBe(true)
    })

    test('在回调返回结果时，runWithScope 应透传返回值', () => {
      const scope = createScope(true)

      const result = runWithScope(scope, () => 'hello')

      expect(result).toBe('hello')
    })

    test('在作用域内注册 onDispose 时，销毁该作用域应执行注册函数', () => {
      const scope = createScope(true)
      const disposer = vi.fn()

      runWithScope(scope, () => {
        onDispose(disposer)
      })

      dispose(scope)

      expect(disposer).toHaveBeenCalledTimes(1)
    })
  })

  describe('边界条件', () => {
    test('在嵌套 runWithScope 后，外层作用域应继续接收后续注册的 disposer', () => {
      const parent = createScope(true)
      const child = createScope(true)
      const calls: string[] = []

      runWithScope(parent, () => {
        onDispose(() => calls.push('parent-1'))

        runWithScope(child, () => {
          onDispose(() => calls.push('child'))
        })

        onDispose(() => calls.push('parent-2'))
      })

      dispose(child)
      expect(calls).toEqual(['child'])

      dispose(parent)
      expect(calls).toEqual(['child', 'parent-1', 'parent-2'])
    })

    test('在 runWithScope 跨 await 后注册 onDispose 时，不应继承原作用域', async () => {
      const scope = createScope(true)
      const calls: string[] = []

      await runWithScope(scope, async () => {
        onDispose(() => calls.push('sync'))
        await Promise.resolve()
        onDispose(() => calls.push('after-await'))
      })

      dispose(scope)

      expect(calls).toEqual(['sync'])
    })
  })

  describe('异常路径', () => {
    test('在回调抛出异常时，runWithScope 应向外抛错', () => {
      const scope = createScope(true)

      expect(() => {
        runWithScope(scope, () => {
          throw new Error('scope error')
        })
      }).toThrow('scope error')
    })
  })

  describe('回归用例', () => {
    test('在嵌套作用域抛错后，外层作用域后续注册的 disposer 仍应正确归属', () => {
      const outer = createScope(true)
      const inner = createScope(true)
      const calls: string[] = []

      runWithScope(outer, () => {
        onDispose(() => calls.push('outer-1'))

        expect(() => {
          runWithScope(inner, () => {
            throw new Error('inner failed')
          })
        }).toThrow('inner failed')

        onDispose(() => calls.push('outer-2'))
      })

      dispose(inner)
      expect(calls).toEqual([])

      dispose(outer)
      expect(calls).toEqual(['outer-1', 'outer-2'])
    })
  })
})

describe('onDispose', () => {
  describe('核心路径', () => {
    test('在 observer 中注册 disposer 后，dispose observer 应执行该 disposer', () => {
      const disposer = vi.fn()
      const observer = createObserver(() => {
        onDispose(disposer)
      })

      dispose(observer)

      expect(disposer).toHaveBeenCalledTimes(1)
    })

    test('在同一作用域注册多个 disposer 时，销毁应按注册顺序执行', () => {
      const order: number[] = []
      const scope = createScope(true)

      runWithScope(scope, () => {
        onDispose(() => order.push(1))
        onDispose(() => order.push(2))
        onDispose(() => order.push(3))
      })

      dispose(scope)

      expect(order).toEqual([1, 2, 3])
    })
  })

  describe('边界条件', () => {
    test('在无活动作用域时，调用 onDispose 应不抛错', () => {
      expect(() => {
        onDispose(() => {
          /* no-op */
        })
      }).not.toThrow()
    })
  })
})

describe('dispose', () => {
  describe('核心路径', () => {
    test('在销毁 observer 后，依赖变化应不再触发该 observer', () => {
      const source = createStore(1)
      let runCount = 0

      const observer = createObserver(() => {
        source()
        runCount++
      })

      expect(runCount).toBe(1)

      dispose(observer)

      source(2)

      expect(runCount).toBe(1)
    })

    test('在销毁作用域后，作用域内 observer 应全部停止响应', () => {
      const source = createStore(1)
      let runCount1 = 0
      let runCount2 = 0
      const scope = createScope(true)

      runWithScope(scope, () => {
        createObserver(() => {
          source()
          runCount1++
        })
        createObserver(() => {
          source()
          runCount2++
        })
      })

      expect(runCount1).toBe(1)
      expect(runCount2).toBe(1)

      dispose(scope)

      source(2)

      expect(runCount1).toBe(1)
      expect(runCount2).toBe(1)
    })
  })

  describe('边界条件', () => {
    test('在销毁空作用域时，dispose 应不抛错', () => {
      const scope = createScope(true)

      expect(() => {
        dispose(scope)
      }).not.toThrow()
    })

    test('在重复销毁同一作用域时，dispose 应保持幂等', () => {
      const disposer = vi.fn()
      const scope = createScope(true)

      runWithScope(scope, () => {
        onDispose(disposer)
      })

      dispose(scope)
      dispose(scope)

      expect(disposer).toHaveBeenCalledTimes(1)
    })
  })

  describe('异常路径', () => {
    test('在 disposer 抛出异常时，dispose 应聚合错误并继续清理', () => {
      const scope = createScope(true)
      const calls: string[] = []

      runWithScope(scope, () => {
        onDispose(() => {
          calls.push('first')
        })
        onDispose(() => {
          calls.push('second')
          throw new Error('dispose error 1')
        })
        onDispose(() => {
          calls.push('third')
          throw new Error('dispose error 2')
        })
      })

      let thrown: unknown
      try {
        dispose(scope)
      } catch (error) {
        thrown = error
      }

      expect(calls).toEqual(['first', 'second', 'third'])
      expect(thrown).toBeInstanceOf(AggregateError)

      const aggregate = thrown as { errors: unknown[]; message: string }
      expect(aggregate.message).toBe('Errors occurred while disposing scope')
      expect(aggregate.errors).toHaveLength(2)
      expect((aggregate.errors[0] as Error).message).toBe('dispose error 1')
      expect((aggregate.errors[1] as Error).message).toBe('dispose error 2')
    })
  })

  describe('回归用例', () => {
    test('在手动销毁子作用域后，父作用域不应重复销毁同一子作用域', () => {
      const parent = createScope(true)
      let child!: Scope
      const childDisposer = vi.fn()

      runWithScope(parent, () => {
        child = createScope()
        runWithScope(child, () => {
          onDispose(childDisposer)
        })
      })

      expect(parent.children?.has(child)).toBe(true)

      dispose(child)

      expect(childDisposer).toHaveBeenCalledTimes(1)
      expect(parent.children?.has(child) ?? false).toBe(false)

      dispose(parent)

      expect(childDisposer).toHaveBeenCalledTimes(1)
    })

    test('在父作用域与 detached 子作用域并存时，销毁父作用域应仅影响挂载作用域', () => {
      const source = createStore(0)
      let mountedRuns = 0
      let detachedRuns = 0
      const parent = createScope(true)
      const detached = createScope(true)

      runWithScope(parent, () => {
        createObserver(() => {
          source()
          mountedRuns++
        })

        runWithScope(detached, () => {
          createObserver(() => {
            source()
            detachedRuns++
          })
        })
      })

      expect(mountedRuns).toBe(1)
      expect(detachedRuns).toBe(1)

      dispose(parent)

      source(1)

      expect(mountedRuns).toBe(1)
      expect(detachedRuns).toBe(2)

      dispose(detached)

      source(2)

      expect(detachedRuns).toBe(2)
    })

    test('在多层作用域嵌套时，销毁根作用域应递归清理所有后代观察者', () => {
      const source = createStore(0)
      let runCount = 0
      const root = createScope(true)

      runWithScope(root, () => {
        const level1 = createScope()

        runWithScope(level1, () => {
          const level2 = createScope()

          runWithScope(level2, () => {
            createObserver(() => {
              source()
              runCount++
            })
          })
        })
      })

      expect(runCount).toBe(1)

      dispose(root)

      source(1)

      expect(runCount).toBe(1)
    })
  })
})

describe('track', () => {
  describe('核心路径', () => {
    test('在 observer 回调内显式 track store 时，store 变化应触发重跑', () => {
      const source = createStore(1)
      let runCount = 0

      createObserver(() => {
        track(source)
        runCount++
      })

      expect(runCount).toBe(1)

      source(2)

      expect(runCount).toBe(2)
    })

    test('在 observer 回调内显式 track 多个 store 时，任一变化都应触发重跑', () => {
      const a = createStore(1)
      const b = createStore(2)
      let runCount = 0

      createObserver(() => {
        track(a)
        track(b)
        runCount++
      })

      expect(runCount).toBe(1)

      a(10)
      expect(runCount).toBe(2)

      b(20)
      expect(runCount).toBe(3)
    })
  })

  describe('边界条件', () => {
    test('在无追踪上下文中调用 track 时，后续 trigger 应不影响无依赖 observer', () => {
      const source = createStore(1)
      let runCount = 0

      track(source)

      createObserver(() => {
        runCount++
      })

      expect(runCount).toBe(1)

      trigger(source)

      expect(runCount).toBe(1)
    })

    test('在显式 track 子路径时，替换父对象应触发依赖更新', () => {
      const source = createStore({ a: { b: 1 } })
      let value = 0

      createObserver(() => {
        track(source.a.b)
        value = untrack(() => source.a.b())
      })

      expect(value).toBe(1)

      source({ a: { b: 2 } })

      expect(value).toBe(2)
    })
  })
})

describe('trigger', () => {
  describe('核心路径', () => {
    test('在手动 trigger 被观察 store 时，observer 应重新执行', () => {
      const source = createStore(1)
      let runCount = 0

      createObserver(() => {
        source()
        runCount++
      })

      expect(runCount).toBe(1)

      trigger(source)

      expect(runCount).toBe(2)
    })

    test('在同一 store 存在多个 observer 时，trigger 应使全部 observer 重跑', () => {
      const source = createStore(1)
      let runCount1 = 0
      let runCount2 = 0

      createObserver(() => {
        source()
        runCount1++
      })

      createObserver(() => {
        source()
        runCount2++
      })

      expect(runCount1).toBe(1)
      expect(runCount2).toBe(1)

      trigger(source)

      expect(runCount1).toBe(2)
      expect(runCount2).toBe(2)
    })

    test('在 batch 中手动 trigger computed 时，应在 batch 结束后触发下游 observer', () => {
      const source = createStore(1)
      const doubled = createComputed(() => source() * 2)
      const order: string[] = []

      createObserver(() => {
        order.push(`observer:${String(doubled())}`)
      })

      order.length = 0

      batch(() => {
        order.push('batch:start')
        trigger(doubled)
        order.push('batch:end')
        expect(order).toEqual(['batch:start', 'batch:end'])
      })

      expect(order).toEqual(['batch:start', 'batch:end', 'observer:2'])
    })
  })

  describe('边界条件', () => {
    test('在 store 没有 observer 时，trigger 应不抛错', () => {
      const source = createStore(1)

      expect(() => {
        trigger(source)
      }).not.toThrow()
    })
  })

  describe('回归用例', () => {
    test('在 trigger 导致 computed 输出不变时，下游 observer 应不重新执行', () => {
      const source = createStore(15)
      const clamped = createComputed(() => Math.min(source(), 10))
      let runCount = 0

      createObserver(() => {
        clamped()
        runCount++
      })

      expect(runCount).toBe(1)

      trigger(source)

      expect(runCount).toBe(1)
    })
  })
})

describe('syncObserver', () => {
  describe('核心路径', () => {
    test('在同步 lazy observer 时，syncObserver 应触发首次执行', () => {
      const source = createStore(1)
      let value = 0
      const observer = createObserver(() => {
        value = source()
      }, true)

      syncObserver(observer)

      expect(value).toBe(1)
    })

    test('在 observer 已同步后再次调用 syncObserver 时，回调应不重复执行', () => {
      const source = createStore(1)
      let runCount = 0
      const observer = createObserver(() => {
        source()
        runCount++
      }, true)

      syncObserver(observer)
      syncObserver(observer)

      expect(runCount).toBe(1)
    })

    test('在 batch 内先更新再 syncObserver 时，observer 应读取到最新值', () => {
      const source = createStore(1)
      let value = 0
      const observer = createObserver(() => {
        value = source()
      }, true)

      syncObserver(observer)
      expect(value).toBe(1)

      batch(() => {
        source(2)
        syncObserver(observer)
      })

      expect(value).toBe(2)
    })
  })

  describe('异常路径', () => {
    test('在 observer 回调抛出异常时，syncObserver 应向外抛错', () => {
      const observer = createObserver(() => {
        throw new Error('sync error')
      }, true)

      expect(() => {
        syncObserver(observer)
      }).toThrow('sync error')
    })
  })

  describe('回归用例', () => {
    test('在 computed 输出未变化时，依赖该 computed 的 observer 应保持不重跑', () => {
      const source = createStore(15)
      const clamped = createComputed(() => Math.min(source(), 10))
      let runCount = 0
      const observer = createObserver(() => {
        clamped()
        runCount++
      }, true)

      syncObserver(observer)
      expect(runCount).toBe(1)

      source(20)

      expect(runCount).toBe(1)
    })

    test('在父子 observer 共同依赖同一数据时，同步链路应保持稳定更新', () => {
      const source = createStore(1)
      let parentRuns = 0
      let childRuns = 0

      const child = createObserver(() => {
        source()
        childRuns++
      }, true)

      const parent = createObserver(() => {
        syncObserver(child)
        source()
        parentRuns++
      }, true)

      syncObserver(parent)

      expect(parentRuns).toBe(1)
      expect(childRuns).toBe(1)

      source(2)

      expect(parentRuns).toBe(2)
      expect(childRuns).toBe(2)
    })

    test('在 observer 既是后代 computed 祖先又依赖该 computed 时，应通过强制重算避免递归', () => {
      const source = createStore(1)
      let observerRunCount = 0
      let computedRunCount = 0

      createObserver(() => {
        observerRunCount++

        const descendantComputed = createComputed(() => {
          computedRunCount++
          return source() * 2
        })

        descendantComputed()
      })

      expect(observerRunCount).toBe(1)
      expect(computedRunCount).toBe(1)

      expect(() => {
        source(2)
      }).not.toThrow()

      expect(observerRunCount).toBe(2)
      expect(computedRunCount).toBe(3)
    })
  })
})

describe('batch', () => {
  describe('核心路径', () => {
    test('在 batch 内多次更新同一 store 时，observer 应仅重跑一次', () => {
      const source = createStore(1)
      let runCount = 0

      createObserver(() => {
        source()
        runCount++
      })

      expect(runCount).toBe(1)

      batch(() => {
        source(2)
        source(3)
        source(4)
      })

      expect(runCount).toBe(2)
      expect(source()).toBe(4)
    })

    test('在 batch 回调返回结果时，batch 应透传该返回值', () => {
      const result = batch(() => 'hello')

      expect(result).toBe('hello')
    })

    test('在 batch 内更新多个 store 时，依赖 observer 应合并为一次重跑', () => {
      const source1 = createStore(1)
      const source2 = createStore(2)
      let runCount = 0

      createObserver(() => {
        source1()
        source2()
        runCount++
      })

      expect(runCount).toBe(1)

      batch(() => {
        source1(10)
        source2(20)
      })

      expect(runCount).toBe(2)
    })
  })

  describe('边界条件', () => {
    test('在嵌套 batch 场景下，observer 应在最外层结束后再执行', () => {
      const source = createStore(1)
      let runCount = 0

      createObserver(() => {
        source()
        runCount++
      })

      expect(runCount).toBe(1)

      batch(() => {
        source(2)

        batch(() => {
          source(3)
        })

        expect(runCount).toBe(1)

        source(4)
      })

      expect(runCount).toBe(2)
    })
  })

  describe('异常路径', () => {
    test('在 batch 回调抛出异常时，batch 应向外抛错', () => {
      expect(() => {
        batch(() => {
          throw new Error('batch error')
        })
      }).toThrow('batch error')
    })

    test('在 batch 回调与排空 observer 同时抛错时，应抛出 AggregateError', () => {
      const source = createStore(0)
      let shouldThrowObserver = false

      createObserver(() => {
        source()
        if (shouldThrowObserver) {
          throw new Error('observer fail')
        }
      })

      let thrown: unknown
      try {
        batch(() => {
          shouldThrowObserver = true
          source(1)
          throw new Error('batch fail')
        })
      } catch (error) {
        thrown = error
      }

      expect(thrown).toBeInstanceOf(AggregateError)

      const aggregate = thrown as AggregateError
      expect(aggregate.message).toBe('Errors occurred while flushing batch')
      expect(aggregate.errors).toHaveLength(2)
      expect((aggregate.errors[0] as Error).message).toBe('batch fail')
      expect((aggregate.errors[1] as Error).message).toBe('observer fail')
    })
  })

  describe('回归用例', () => {
    test('在同一 batch 内 source 更新与 trigger(computed) 并存时，下游 observer 应仅执行一次', () => {
      const source = createStore(1)
      const doubled = createComputed(() => source() * 2)
      let runCount = 0

      createObserver(() => {
        doubled()
        runCount++
      })

      expect(runCount).toBe(1)

      batch(() => {
        source(2)
        trigger(doubled)
      })

      expect(runCount).toBe(2)
    })

    test('在链式 observer 触发中，应保持单批次顺序稳定且同批去重', () => {
      const source = createStore(0)
      const middle = createStore(0)
      const target = createStore(0)
      const order: string[] = []

      createObserver(() => {
        source()
        order.push('source')
        middle((value) => value + 1)
        middle((value) => value + 1)
      })

      createObserver(() => {
        middle()
        order.push('middle')
        target((value) => value + 1)
      })

      createObserver(() => {
        target()
        order.push('target')
      })

      order.length = 0

      batch(() => {
        source(1)
        source(2)
      })

      expect(order).toEqual(['source', 'middle', 'target'])
    })

    test('在 batch 抛错后，当轮已入队 observer 仍应执行并在后续继续可用', () => {
      const source = createStore(1)
      let runCount = 0

      createObserver(() => {
        source()
        runCount++
      })

      expect(runCount).toBe(1)

      expect(() => {
        batch(() => {
          source(2)
          throw new Error('batch fail')
        })
      }).toThrow('batch fail')

      expect(runCount).toBe(2)

      source(3)

      expect(runCount).toBe(3)
    })

    test('在观察者互相触发形成循环时，应在超过最大迭代后抛错且后续可恢复', () => {
      const a = createStore(0)
      const b = createStore(0)
      let enabled = false
      let aRuns = 0
      let bRuns = 0

      const aObserver = createObserver(() => {
        a()
        aRuns++
        if (enabled) {
          trigger(b)
        }
      })

      const bObserver = createObserver(() => {
        b()
        bRuns++
        if (enabled) {
          trigger(a)
        }
      })

      enabled = true

      expect(() => {
        trigger(a)
      }).toThrow('Maximum observer flush iterations exceeded (10000)')
      expect(aRuns).toBeGreaterThan(0)
      expect(bRuns).toBeGreaterThan(0)
      expect(aObserver.state).toBe(ObserverState.SYNCED)
      expect(bObserver.state).toBe(ObserverState.SYNCED)

      enabled = false
      const prevARuns = aRuns
      const prevBRuns = bRuns

      expect(() => {
        trigger(a)
      }).not.toThrow()

      expect(aRuns).toBe(prevARuns + 1)
      expect(bRuns).toBe(prevBRuns)
      expect(aObserver.state).toBe(ObserverState.SYNCED)
      expect(bObserver.state).toBe(ObserverState.SYNCED)
    })
  })
})

describe('untrack', () => {
  describe('核心路径', () => {
    test('在 untrack 中读取 store 时，该读取应不建立依赖', () => {
      const source = createStore(1)
      let runCount = 0

      createObserver(() => {
        untrack(() => source())
        runCount++
      })

      expect(runCount).toBe(1)

      source(2)

      expect(runCount).toBe(1)
    })

    test('在部分使用 untrack 时，未包裹依赖变化应继续触发 observer', () => {
      const tracked = createStore(1)
      const untrackedSource = createStore(2)
      let runCount = 0

      createObserver(() => {
        tracked()
        untrack(() => untrackedSource())
        runCount++
      })

      expect(runCount).toBe(1)

      tracked(10)
      expect(runCount).toBe(2)

      untrackedSource(20)
      expect(runCount).toBe(2)
    })

    test('在 untrack 回调返回结果时，untrack 应透传该结果', () => {
      const source = createStore('hello')

      const result = untrack(() => source())

      expect(result).toBe('hello')
    })
  })

  describe('边界条件', () => {
    test('在嵌套 untrack 场景下，内部读取应保持不建立依赖', () => {
      const source = createStore(1)
      let runCount = 0

      createObserver(() => {
        untrack(() => {
          untrack(() => {
            source()
          })
        })
        runCount++
      })

      expect(runCount).toBe(1)

      source(2)

      expect(runCount).toBe(1)
    })

    test('在 untrack 的 async 回调跨 await 时，前后读取都不应建立依赖', async () => {
      const source = createStore(1)
      let observerRunCount = 0
      let asyncReadCount = 0
      let resolveDone!: () => void
      const done = new Promise<void>((resolve) => {
        resolveDone = resolve
      })

      createObserver(() => {
        void untrack(async () => {
          source()
          asyncReadCount++
          await Promise.resolve()
          source()
          asyncReadCount++
          resolveDone()
        })
        observerRunCount++
      })

      await done

      expect(observerRunCount).toBe(1)
      expect(asyncReadCount).toBe(2)

      source(2)

      expect(observerRunCount).toBe(1)
      expect(asyncReadCount).toBe(2)
    })
  })

  describe('异常路径', () => {
    test('在 untrack 回调抛出异常时，untrack 应向外抛错', () => {
      expect(() => {
        untrack(() => {
          throw new Error('untrack error')
        })
      }).toThrow('untrack error')
    })
  })

  describe('回归用例', () => {
    test('在 untrack 回调抛错后，后续依赖追踪应保持可用', () => {
      const tracked = createStore(1)
      const untrackedSource = createStore(1)
      let runCount = 0

      createObserver(() => {
        tracked()

        expect(() => {
          untrack(() => {
            untrackedSource()
            throw new Error('inner failure')
          })
        }).toThrow('inner failure')

        runCount++
      })

      expect(runCount).toBe(1)

      tracked(2)
      expect(runCount).toBe(2)

      untrackedSource(2)
      expect(runCount).toBe(2)
    })
  })
})

describe('peek', () => {
  describe('核心路径', () => {
    test('在读取 signal 时，peek 应返回当前值', () => {
      const source = createStore(1)

      expect(peek(source)).toBe(1)
    })

    test('在 observer 中使用 peek 读取时，不应建立依赖', () => {
      const source = createStore(1)
      let runCount = 0

      createObserver(() => {
        peek(source)
        runCount++
      })

      expect(runCount).toBe(1)

      source(2)

      expect(runCount).toBe(1)
    })
  })
})

describe('watch', () => {
  describe('核心路径', () => {
    test('在 source 变化时，watch 应收到新旧值', () => {
      const source = createStore(1)
      const calls: [number, number | undefined][] = []
      const watcher = watch(source, (value, prev) => {
        calls.push([value, prev])
      })

      expect(calls).toEqual([])

      source(2)
      source(3)

      expect(calls).toEqual([
        [2, 1],
        [3, 2],
      ])

      dispose(watcher)
    })

    test('在 immediate 为 true 时，watch 应先执行一次初始回调', () => {
      const source = createStore(1)
      const calls: [number, number | undefined][] = []
      const watcher = watch(
        source,
        (value, prev) => {
          calls.push([value, prev])
        },
        { immediate: true },
      )

      expect(calls).toEqual([[1, undefined]])

      source(2)

      expect(calls).toEqual([
        [1, undefined],
        [2, 1],
      ])

      dispose(watcher)
    })
  })

  describe('边界条件', () => {
    test('在 callback 内读取其它 signal 时，不应把 callback 读取纳入依赖', () => {
      const source = createStore(1)
      const extra = createStore(10)
      let callbackRuns = 0
      const watcher = watch(source, () => {
        extra()
        callbackRuns++
      })

      source(2)
      expect(callbackRuns).toBe(1)

      extra(20)
      expect(callbackRuns).toBe(1)

      dispose(watcher)
    })

    test('在使用自定义 equals 时，语义等值变化不应触发 callback', () => {
      const source = createStore({ id: 1, value: 'a' })
      const calls: string[] = []
      const watcher = watch(
        source,
        (value, prev) => {
          calls.push(`${String(prev?.id ?? -1)}->${String(value.id)}`)
        },
        { equals: (prev, next) => prev.id === next.id },
      )

      source({ id: 1, value: 'b' })
      source({ id: 2, value: 'c' })

      expect(calls).toEqual(['1->2'])

      dispose(watcher)
    })
  })
})

describe('isSignal', () => {
  describe('核心路径', () => {
    test('在传入 store 时，isSignal 应返回 true', () => {
      const { store } = createReactiveSamples()

      expect(isSignal(store)).toBe(true)
    })

    test('在传入 computed 时，isSignal 应返回 true', () => {
      const { computed } = createReactiveSamples()

      expect(isSignal(computed)).toBe(true)
    })

    test('在传入 observer 时，isSignal 应返回 false', () => {
      const { observer } = createReactiveSamples()

      expect(isSignal(observer)).toBe(false)
    })
  })

  describe('边界条件', () => {
    test.each(nonReactiveValues)(
      '在传入 %s 时，isSignal 应返回 false',
      (_, value) => {
        expect(isSignal(value)).toBe(false)
      },
    )

    test('在传入未注册的结构伪造函数时，isSignal 应返回 false', () => {
      const fakeSignalLike = Object.assign(() => 1, { observers: null })

      expect(isSignal(fakeSignalLike)).toBe(false)
    })
  })
})

describe('isComputed', () => {
  describe('核心路径', () => {
    test('在传入 computed 时，isComputed 应返回 true', () => {
      const { computed } = createReactiveSamples()

      expect(isComputed(computed)).toBe(true)
    })

    test('在传入 store 时，isComputed 应返回 false', () => {
      const { store } = createReactiveSamples()

      expect(isComputed(store)).toBe(false)
    })

    test('在传入 observer 时，isComputed 应返回 false', () => {
      const { observer } = createReactiveSamples()

      expect(isComputed(observer)).toBe(false)
    })
  })

  describe('边界条件', () => {
    test.each(nonReactiveValues)(
      '在传入 %s 时，isComputed 应返回 false',
      (_, value) => {
        expect(isComputed(value)).toBe(false)
      },
    )

    test('在传入未注册的结构伪造对象时，isComputed 应返回 false', () => {
      const fakeComputedLike = Object.assign(() => 1, {
        callback: vi.fn(),
        children: null,
        disposers: null,
        level: 0,
        parent: null,
        signals: null,
        state: 0,
      })

      expect(isComputed(fakeComputedLike)).toBe(false)
    })
  })
})

describe('isObserver', () => {
  describe('核心路径', () => {
    test('在传入 observer 时，isObserver 应返回 true', () => {
      const { observer } = createReactiveSamples()

      expect(isObserver(observer)).toBe(true)
    })

    test('在传入 computed 时，isObserver 应返回 true', () => {
      const { computed } = createReactiveSamples()

      expect(isObserver(computed)).toBe(true)
    })

    test('在传入 store 时，isObserver 应返回 false', () => {
      const { store } = createReactiveSamples()

      expect(isObserver(store)).toBe(false)
    })
  })

  describe('边界条件', () => {
    test.each(nonReactiveValues)(
      '在传入 %s 时，isObserver 应返回 false',
      (_, value) => {
        expect(isObserver(value)).toBe(false)
      },
    )

    test('在传入未注册的结构伪造对象时，isObserver 应返回 false', () => {
      const fakeObserverLike = {
        callback: vi.fn(),
        children: null,
        disposers: null,
        level: 0,
        parent: null,
        signals: null,
        state: 0,
      }

      expect(isObserver(fakeObserverLike)).toBe(false)
    })
  })
})

describe('isStoreNode', () => {
  describe('核心路径', () => {
    test('在传入 store 根节点时，isStoreNode 应返回 true', () => {
      const { store } = createReactiveSamples()

      expect(isStoreNode(store)).toBe(true)
    })

    test('在传入 store 子节点时，isStoreNode 应返回 true', () => {
      const { child } = createReactiveSamples()

      expect(isStoreNode(child)).toBe(true)
    })

    test('在传入 computed 时，isStoreNode 应返回 false', () => {
      const { computed } = createReactiveSamples()

      expect(isStoreNode(computed)).toBe(false)
    })

    test('在传入 observer 时，isStoreNode 应返回 false', () => {
      const { observer } = createReactiveSamples()

      expect(isStoreNode(observer)).toBe(false)
    })
  })

  describe('边界条件', () => {
    test.each(nonReactiveValues)(
      '在传入 %s 时，isStoreNode 应返回 false',
      (_, value) => {
        expect(isStoreNode(value)).toBe(false)
      },
    )

    test('在传入未注册的结构伪造函数时，isStoreNode 应返回 false', () => {
      const fakeStoreNodeLike = Object.assign(() => ({ value: 1 }), {
        value: () => 1,
      })

      expect(isStoreNode(fakeStoreNodeLike)).toBe(false)
    })
  })
})
