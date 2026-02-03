import { get, set } from './utils'

export const ROOT = Symbol('ROOT')
export const PATH = Symbol('PATH')
export const VALUE = Symbol('VALUE')
export const SELF = Symbol('SELF')
export const PARENT = Symbol('PARENT')
export const CHILDREN = Symbol('CHILDREN')
export const OBSERVERS = Symbol('OBSERVERS')

export const SIGNALS = Symbol('SIGNALS')

export enum ObserverState {
  /**
   * 已和观测数据同步
   */
  SYNCED,
  /**
   * 和观测数据不同步
   */
  STALE,
  /**
   * 待定
   */
  UNRESOLVED,
}

/**
 * 计算属性
 *
 * - 在被访问时，返回最新值
 * - 在被访问时，才去求值
 * - 在求值时，如果依赖的 Signal 没有改变，则不应该执行 getter ，而是返回缓存的值
 */
export interface Computed<V> extends Getter<V>, Observer, Signal {}

export type ComputedGetter<P, N extends P = P> = (prev: P) => N

export type Getter<V> = () => V

export interface Observer {
  /**
   * 回调函数
   *
   * `runObserver` 会调用 `callback`
   * 然后收集期间访问过的 `Signal`
   */
  callback: VoidFunction
  /**
   * 子观察者
   *
   * 在 `callback` 中，创建的 `Observer` 会添加到 `children` 中
   */
  children: null | Set<Observer>
  /**
   * 清理函数
   *
   * 通过 `onCleanup` 注册的函数会添加到 `cleanups` 中
   * 在清理当前 `Observer` 时，会调用 `cleanups` 中的函数
   */
  cleanups: null | VoidFunction[]
  /**
   * 观测者深度
   *
   * 子观测者 `level` 为父观测者 `level` 加一
   * 用于快速判断一个 `Observer` 是否是另一个 `Observer` 的祖先 `Observer`
   */
  level: number
  /**
   * 父观察者
   *
   * 在 `callback` 中，所创建 `Observer` 的 `parent` 为当前 `Observer`
   */
  parent?: Observer
  /**
   * 观测的响应式数据
   *
   * 在 `callback` 中，访问的 `Signal` 会添加到 `[SIGNALS]` 中
   */
  [SIGNALS]: null | Set<Signal>
  /**
   * 观测者状态
   */
  state: ObserverState
}

export type Setter<V> = (value: ((value: V) => V) | V) => void

/**
 * 可观察的信号
 */
export interface Signal {
  [OBSERVERS]: null | Set<Observer>
}

/**
 * 响应式数据节点
 *
 * 访问代理数据的 `内部` 属性，相当于访问原始数据的同名属性
 * 访问代理数据的 `非内部` 属性（也就是 `node[VALUE]` 的属性）时，会返回对应的 `StoreNode`
 * 以无参方式调用代理数据时，返回当前节点的值，同时执行 `track(node)`
 * 以有参方式调用代理数据时，写入当前节点的值，同时执行 `trigger(node)`
 */
export type StoreNode<V> = {
  /**
   * 当前节点的值
   *
   * 根据 `[PATH]` 属性，从 `[ROOT]` 属性中动态获取
   */
  readonly [VALUE]: V
} & Children<V> &
  Getter<V> &
  Setter<V> &
  StoreNodeRaw<V>

type Children<V> = V extends object
  ? { [K in keyof V]-?: StoreNode<V[K]> }
  : object

/**
 * 响应式数据节点原始数据
 */
interface StoreNodeRaw<V> extends Signal, VoidFunction {
  /**
   * 当前节点的子节点
   *
   * 缓存已经创建的子节点
   */
  [CHILDREN]?: Children<V>

  /**
   * 当前节点的父节点
   *
   * `track(node)` 会递归触发 `track(node[PARENT])`
   */
  readonly [PARENT]?: StoreNode<unknown>

  /**
   * 当前节点在根节点上的路径
   *
   * 和 `[ROOT]` 属性配合使用，用于读写当前节点的值
   * 根节点的 `[PATH]` 属性为空数组
   */
  readonly [PATH]: readonly PropertyKey[]

  /**
   * 当前节点的根节点
   *
   * 和 `[PATH]` 属性配合使用，用于读写当前节点的值
   * 所有子节点引用同一个 `[ROOT]` ，同时 `[ROOT]` 属性不可变
   * 对根节点写入，做的是 `store[ROOT].value = newValue`
   * 对非根节点写入，做的是 `set(store[ROOT].value, path, newValue)`
   * 这样可以确保所有子节点永远引用同一个源数据
   */
  readonly [ROOT]: { value: unknown }

  /**
   * 当前原始数据对应的代理数据
   */
  readonly [SELF]: StoreNode<V>
}

const PASSTHROUGH_KEYS = new Set<PropertyKey>([
  CHILDREN,
  OBSERVERS,
  PARENT,
  PATH,
  ROOT,
])

const handler: ProxyHandler<StoreNodeRaw<unknown>> = {
  apply(target, _thisArg, args) {
    const self = target[SELF]
    if (args.length === 0) {
      track(self)
      return self[VALUE]
    } else {
      const prevValue = self[VALUE]

      let value = args[0] as unknown
      if (typeof value === 'function') {
        value = (value as (value: unknown) => unknown)(prevValue)
      }
      if (prevValue === value) return

      const root = target[ROOT]
      const path = target[PATH]
      if (!path.length) {
        root.value = value
      } else {
        set(root.value, path, value)
      }

      trigger(self)
    }
  },
  get(target, key, receiver) {
    if (PASSTHROUGH_KEYS.has(key)) {
      return target[key as keyof StoreNodeRaw<unknown>]
    }

    const root = target[ROOT]
    const path = target[PATH]
    if (key === VALUE) return get(root.value, path)

    target[CHILDREN] = target[CHILDREN] ?? {}
    const children = target[CHILDREN] as Record<PropertyKey, unknown>
    return (
      children[key] ??
      (children[key] = createStoreInternal(
        root,
        [...path, key],
        receiver as StoreNode<unknown>,
      ))
    )
  },
}

export function createStore<R>(source: R): StoreNode<R> {
  return createStoreInternal({ value: source }, []) as StoreNode<R>
}

function createStoreInternal(
  root: { value: unknown },
  path: PropertyKey[],
  parent?: StoreNode<unknown>,
): StoreNode<unknown> {
  // Proxy 的 apply trap 只对函数目标有效，所以需要用函数作为目标
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  const node: StoreNodeRaw<unknown> = Object.assign(() => {}, {
    [OBSERVERS]: null,
    [PARENT]: parent,
    [PATH]: path,
    [ROOT]: root,
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    [SELF]: null!,
  })
  const proxy = new Proxy(node, handler) as unknown as StoreNode<unknown>
  // 初始化 `[SELF]` 属性，因为 `[SELF]` 属性是只读的，所以需要断言来临时绕过只读检查
  ;(node as { [SELF]: StoreNode<unknown> })[SELF] = proxy
  return proxy
}

/**
 * 当前正在运行的 `Observer`
 */
export let ActiveObserver: null | Observer = null

/**
 * `batch` 回调执行时收集的待运行 Observer 集合
 */
export let BatchedObservers: null | Set<Observer> = null

/**
 * 批量执行回调
 *
 * 在 `batch` 模式下，`Observer` 会延迟同步
 * 直至 `batch` 回调执行完毕，才会同步所有 `Observer`
 */
export function batch<T>(callback: () => T): T {
  if (BatchedObservers) {
    return callback()
  }

  BatchedObservers = new Set()
  try {
    return callback()
  } finally {
    const observers = BatchedObservers
    BatchedObservers = null
    flushObservers(Array.from(observers))
  }
}

/**
 * 清理 `Observer`
 */
export function cleanObserver(observer: Observer): void {
  if (observer.children) {
    for (const child of observer.children) {
      cleanObserver(child)
    }
    observer.children = null
  }

  if (observer[SIGNALS]) {
    for (const store of observer[SIGNALS]) {
      store[OBSERVERS]?.delete(observer)
    }
    observer[SIGNALS] = null
  }

  if (observer.cleanups) {
    for (const cleanup of observer.cleanups) {
      cleanup()
    }
    observer.cleanups = null
  }

  observer.state = ObserverState.SYNCED
}

/**
 * 创建计算属性
 */
export function createComputed<V>(
  getter: ComputedGetter<NoInfer<V> | undefined, V>,
): Computed<V>
export function createComputed<V>(
  getter: ComputedGetter<NoInfer<V>, V>,
  init: V,
): Computed<V>
export function createComputed<V>(
  getter: ComputedGetter<NoInfer<V> | undefined, V>,
  init?: V,
): Computed<V> {
  let computing = false
  let value = init

  const computed = Object.assign(
    () => {
      if (computing) {
        throw new Error('Circular dependency detected in computed')
      }
      if (computed.state !== ObserverState.SYNCED) {
        computing = true
        try {
          syncObserver(computed)
        } finally {
          computing = false
        }
      }
      track(computed)
      return value
    },
    { [OBSERVERS]: null },
    createObserver(() => {
      const prevValue = value
      value = getter(prevValue)
      if (value !== prevValue) {
        trigger(computed)
      }
    }),
  ) as Computed<V>

  return computed
}

/**
 * 创建 `Effect`
 */
export function createEffect(callback: VoidFunction): Observer {
  const observer = createObserver(callback)
  runObserver(observer)
  return observer
}

/**
 * 创建 `Observer`
 */
export function createObserver(callback: VoidFunction): Observer {
  const observer: Observer = {
    callback,
    children: null,
    cleanups: null,
    level: 0,
    [SIGNALS]: null,
    state: ObserverState.STALE,
  }
  if (ActiveObserver) {
    observer.parent = ActiveObserver
    observer.level = ActiveObserver.level + 1
    ActiveObserver.children = ActiveObserver.children ?? new Set()
    ActiveObserver.children.add(observer)
  }
  return observer
}

/**
 * 同步传入的 `Observer` 集合
 *
 * 在 `batch` 模式下同步。过程中，产生的新 `Observer` 也会被间接递归同步
 * 直至稳定
 */
export function flushObservers(observers: Observer[]): void {
  if (observers.length === 0) return

  batch(() => {
    for (const observer of observers) {
      syncObserver(observer)
    }
  })
}

export function isComputed(
  value: Observer | Signal,
): value is Computed<unknown> {
  return value instanceof Object && OBSERVERS in value && SIGNALS in value
}

/**
 * 注册清理函数
 */
export function onCleanup(cleanup: VoidFunction): void {
  if (ActiveObserver) {
    ;(ActiveObserver.cleanups ?? (ActiveObserver.cleanups = [])).push(cleanup)
  }
}

/**
 * 运行 `Observer`
 *
 * 在运行 `Observer` 之前，会先清理 `Observer`
 * 然后将 `Observer` 设置为 `ActiveObserver`
 * 在运行 `Observer` 之后，会将 `ActiveObserver` 恢复为之前的状态
 */
export function runObserver(observer: Observer): void {
  cleanObserver(observer)
  const prevActiveObserver = ActiveObserver
  ActiveObserver = observer
  try {
    observer.callback()
  } finally {
    ActiveObserver = prevActiveObserver
  }
}

/**
 * 将 `Observer` 和观测数据同步
 *
 * 在 `Observer` 树中，从当前 `Observer` 开始，向上查找状态为 `UNRESOLVED` 或 `STALE` 的 `Observer`
 * 构成 `ancestors` 链。然后，从 `ancestors` 链顶端开始，在解析状态后
 * 执行第一个状态为 `STALE` 的 `Observer`
 * 避免无意义的重复执行
 *
 * 解析状态核心逻辑如下
 * 当 `Observer` 状态为待定值(`UNRESOLVED`)时
 * 需要将其状态解析为确定值(`SYNCED` 或 `STALE`)
 * `Observer` 状态为 `UNRESOLVED`
 * 说明，在观测图(DAG)中，这个 `Observer` 的下游(即它直接或间接观测的 `Signal`)中
 * 存在状态为 `STALE` 的 `Computed`
 * 对于这个 `Observer` 直接观测的 `Computed`
 * 当状态为 `SYNCED` 时 ，我们不关心
 * 当状态为 `UNRESOLVED` 时 ，我们递归确定状态
 * 当状态为 `STALE` 时 ，我们通过 `syncObserver` 对它进行同步
 * 同步过程中，如果值有改变会触发 `trigger` (`Computed` 实现保证)
 * 进而使观测这个 `Computed` 的 `Observer` 状态变为 `STALE` (`trigger` 实现保证)
 *
 * 但是，这里存在一种情况
 * 当一个 `observer` 即是 `computed` 的 `ancestor` , 同时又是这个 `computed` 的观测者时
 * 在 `computed` 状态为 `STALE` ，`observer` 状态为 `UNRESOLVED`
 * 而解析 `observer` 状态需要先同步 `computed` 时
 * 此时，同步 `computed` 又会需要先同步 `observer`
 * 会造成无限循环
 * 我们在这种情况下，同步 `computed` 时
 * 不去使用 `syncObserver` 同步 `computed`
 * 而是直接使用 `runObserver` 来同步
 * 这个计算是必要的
 * 另外，为了最佳性能，我们将这个计算放在最后
 * 也就是说，当 `observer` 观测的其它 `computed` ，在同步时
 * 如果将这个 `observer` 的状态改为 `STALE` ，那么我们就避免了此次 `runObserver`
 */
export function syncObserver(observer: Observer): void {
  if (observer.state === ObserverState.SYNCED) return

  const ancestors = [observer]
  let parent = observer.parent
  while (parent && parent.state !== ObserverState.SYNCED) {
    ancestors.push(parent)
    parent = parent.parent
  }

  const queue: Computed<unknown>[] = []
  function traverse(observer: Observer) {
    observer[SIGNALS]?.forEach((signal) => {
      if (isComputed(signal)) {
        if (signal.state === ObserverState.STALE) {
          queue.push(signal)
        } else if (signal.state === ObserverState.UNRESOLVED) {
          traverse(signal)
          queue.push(signal)
        }
      }
    })
  }

  for (const ancestor of ancestors.reverse()) {
    if (ancestor.state === ObserverState.UNRESOLVED) {
      queue.length = 0
      traverse(ancestor)

      const deferred: Computed<unknown>[] = []
      let i = 0
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      while (i < queue.length && ancestor.state === ObserverState.UNRESOLVED) {
        const current = queue[i++]

        let level = current.level
        let ancestorOfCurrent: Observer = current
        while (level > ancestor.level) {
          // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
          ancestorOfCurrent = ancestorOfCurrent.parent!
          level--
        }

        if (ancestorOfCurrent === ancestor) {
          deferred.push(current)
        } else {
          syncObserver(current)
        }
      }

      i = 0
      while (
        i < deferred.length &&
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
        ancestor.state === ObserverState.UNRESOLVED
      ) {
        runObserver(deferred[i++])
      }
    }

    if (ancestor.state === ObserverState.STALE) {
      runObserver(ancestor)
      break
    } else {
      ancestor.state = ObserverState.SYNCED
    }
  }
}

/**
 * 跟踪信号
 */
export function track(signal: Signal): void {
  if (ActiveObserver) {
    const observers = signal[OBSERVERS] ?? (signal[OBSERVERS] = new Set())
    observers.add(ActiveObserver)

    const signals =
      ActiveObserver[SIGNALS] ?? (ActiveObserver[SIGNALS] = new Set())
    signals.add(signal)

    const parent = (signal as StoreNode<unknown>)[PARENT]
    if (parent) {
      track(parent)
    }
  }
}

/**
 * 触发信号
 *
 * 将直接观测该信号的 `Observer`，置为 `STALE` 状态
 * 将间接观测该信号的 `Observer`，置为 `UNRESOLVED` 状态
 * 将本次触发中被置为 `STALE` 和 `UNRESOLVED` 的普通 `Observer`
 * 放入执行计划(`BatchedObservers` 或 直接 `flushObservers` )中
 *
 * 这是本系统中将 `Observer` 状态
 * 由 `SYNCED` 变为 `UNRESOLVED` 或 `STALE`
 * 也即由 `SYNCED` 变为 非 `SYNCED`
 * 或由 `UNRESOLVED` 变为 `STALE`
 * 的唯一入口
 *
 * `Observer` 状态改变核心逻辑如下
 * 当 `Signal` 的值改变时，直接观测它的 `Observer` 应被设置为 `STALE` 状态
 * 当 `Computed` 的状态改变为 `STALE` 或 `UNRESOLVED` 时，观测它的 `Observer` 应被设置为 `UNRESOLVED` 状态
 *
 * `Computed` 被读取后，其状态应被置为 `SYNCED`
 *
 * 一次响应式数据修改提交完成(`batch` 完成 或 非 `batch` 下修改 `Store`)后
 * 对于涉及到的 `Observer`
 * 普通 `Observer` 的状态应被置为 `SYNCED`
 * `Computed` 的状态，视其是否被读取过，应为 `SYNCED` 或 `UNRESOLVED`
 */
export function trigger(signal: Signal): void {
  if (signal[OBSERVERS]) {
    const observers: Observer[] = []
    /**
     * 系统中唯一一处将 `Observer` 由 `SYNCED` 变为 非 `SYNCED` 的地方
     * 此时，对于
     * - 普通 `Observer` ，我们将加入执行计划
     * - `Computed` ，向观测图上游(即观测当前 `Computed` 的其它 `Observer`)传播 `UNRESOLVED` 状态
     *
     * 当需要处理的 `Observer` 为 非 `SYNCED` 时
     * 说明其被处理过
     * 但是，我们也不能仅仅因为被处理过，就跳过
     * 因为，在观测图中当前 `Observer` 的上游可能有变化
     * 比如，有新的 `Observer` 观测了当前 `observer`
     * 我们继续分析
     * 这种情况说明当前 `observer` 为 `Computed` ，且被读取过
     * 则其状态应为 `SYNCED`，我们不会跳过
     */
    function traverse(
      signal: Signal,
      state: ObserverState.STALE | ObserverState.UNRESOLVED,
    ) {
      signal[OBSERVERS]?.forEach((observer) => {
        if (observer.state === ObserverState.SYNCED) {
          observer.state = state
          if (isComputed(observer)) {
            traverse(observer, ObserverState.UNRESOLVED)
          } else {
            observers.push(observer)
          }
        } else if (observer.state === ObserverState.UNRESOLVED) {
          observer.state = state
        }
      })
    }

    traverse(signal, ObserverState.STALE)

    if (BatchedObservers) {
      for (const observer of observers) {
        BatchedObservers.add(observer)
      }
    } else {
      flushObservers(observers)
    }
  }
}

/**
 * 在非响应式上下文中执行回调
 */
export function untrack<T>(callback: () => T): T {
  const prevActiveObserver = ActiveObserver
  ActiveObserver = null
  try {
    return callback()
  } finally {
    ActiveObserver = prevActiveObserver
  }
}
