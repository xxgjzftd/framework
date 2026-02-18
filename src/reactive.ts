import { get, set } from './utils'

const ROOT = Symbol('ROOT')
const PATH = Symbol('PATH')
const VALUE = Symbol('VALUE')
const SELF = Symbol('SELF')
const PARENT = Symbol('PARENT')
const CHILDREN = Symbol('CHILDREN')
const OBSERVERS = Symbol('OBSERVERS')

const SIGNALS = Symbol('SIGNALS')

const MAX_FLUSH_ITERATIONS = 10000
const MAX_FLUSH_ITERATIONS_ERROR_MESSAGE = `Maximum observer flush iterations exceeded (${String(MAX_FLUSH_ITERATIONS)})`
const DISPOSE_ERROR_MESSAGE = 'Errors occurred while disposing scope'
const BATCH_FLUSH_ERROR_MESSAGE = 'Errors occurred while flushing batch'

const SignalRegistry = new WeakSet()
const ObserverRegistry = new WeakSet()
const ComputedRegistry = new WeakSet()
const StoreNodeRegistry = new WeakSet()

export enum ObserverState {
  /**
   * 已同步
   */
  SYNCED,
  /**
   * 过时
   */
  STALE,
  /**
   * 未解析
   */
  UNRESOLVED,
}

/**
 * 计算属性 (Computed)。惰性求值，结果会被缓存。
 */
export interface Computed<V> extends Observer, Signal<V> {}

export type ComputedGetter<P, N extends P = P> = (prev: P) => N

export type EqualityFn<V> = (prev: V, next: V) => boolean

export type Getter<V> = () => V

/**
 * 观察者 (Observer)，扩展 Scope 以支持响应式追踪。
 */
export interface Observer extends Scope {
  /**
   * 副作用函数，用于收集依赖。
   */
  callback: VoidFunction
  /**
   * 此观察者依赖的信号 (Signal) 集合。
   */
  [SIGNALS]: null | Set<Signal<unknown>>
  /**
   * 当前状态 (`SYNCED`, `STALE`, `UNRESOLVED`)。
   */
  state: ObserverState
}

/**
 * 作用域 (Scope)，用于管理子作用域和清理函数的所有权容器。
 */
export interface Scope {
  /**
   * 嵌套的子作用域。
   */
  children: null | Set<Scope>
  /**
   * 在销毁时运行的清理函数。
   */
  disposers: null | VoidFunction[]
  /**
   * 作用域在嵌套树中的深度。
   */
  level: number
  /**
   * 父作用域。
   */
  parent: null | Scope
}

export type Setter<V> = (value: ((value: V) => V) | V) => void

export interface WatchOptions<V> {
  equals?: EqualityFn<V>
  immediate?: boolean
}

interface ComputedOptions<V> {
  equals?: EqualityFn<V>
}

interface StoreOptions<V> {
  equals?: EqualityFn<V>
}

interface StoreRoot {
  equals: EqualityFn<unknown>
  value: unknown
}

const DEFAULT_EQUALS: EqualityFn<unknown> = Object.is

/**
 * 可观察的信号 (Signal)。
 */
export interface Signal<V> extends Getter<V> {
  [OBSERVERS]: null | Set<Observer>
}

/**
 * 响应式数据节点 (StoreNode)。
 *
 * 作为函数调用以读/写值，作为对象访问以获取嵌套节点。
 */
export type StoreNode<V> = {
  /**
   * 当前节点的值。动态地从根节点 (`ROOT`) 中获取。
   */
  readonly [VALUE]: V
} & Children<V> &
  Setter<V> &
  StoreNodeRaw<V>

type Children<V> = V extends object
  ? { [K in keyof V]-?: StoreNode<V[K]> }
  : object

/**
 * StoreNode 的内部原始数据结构。
 */
interface StoreNodeRaw<V> extends Signal<V> {
  /**
   * 缓存的子节点。
   */
  [CHILDREN]?: Children<V>

  /**
   * 父节点，用于依赖追踪的向上传播。
   */
  readonly [PARENT]?: StoreNode<unknown>

  /**
   * 当前节点在根数据上的访问路径。
   */
  readonly [PATH]: readonly PropertyKey[]

  /**
   * 所有节点共享的根数据容器。
   */
  readonly [ROOT]: StoreRoot

  /**
   * 指向 StoreNode 代理对象本身。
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
      const root = target[ROOT]
      const prevValue = self[VALUE]

      let value = args[0] as unknown
      if (typeof value === 'function') {
        value = (value as (value: unknown) => unknown)(prevValue)
      }
      const path = target[PATH]
      const equals = path.length === 0 ? root.equals : DEFAULT_EQUALS
      if (equals(prevValue, value)) return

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

export function createStore<R>(
  source: R,
  options?: StoreOptions<R>,
): StoreNode<R> {
  // 自定义比较器仅用于根节点写入，子路径写入保持 Object.is 语义。
  return createStoreInternal(
    {
      equals: (options?.equals ?? DEFAULT_EQUALS) as EqualityFn<unknown>,
      value: source,
    },
    [],
  ) as StoreNode<R>
}

function createStoreInternal(
  root: StoreRoot,
  path: PropertyKey[],
  parent?: StoreNode<unknown>,
): StoreNode<unknown> {
  // StoreNode 必须是函数，以便 Proxy 的 apply trap 生效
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
  // 回填 [SELF] 属性，指向代理本身
  ;(node as { [SELF]: StoreNode<unknown> })[SELF] = proxy

  SignalRegistry.add(proxy as unknown as object)
  StoreNodeRegistry.add(proxy as unknown as object)

  return proxy
}

/**
 * 当前活跃的作用域，用于所有权管理和清理函数注册。
 */
let ActiveScope: null | Scope = null

/**
 * 当前正在追踪依赖的观察者。
 */
let TrackingObserver: null | Observer = null

/**
 * 在 `batch` 期间收集的待运行观察者。
 */
let BatchedObservers: null | Set<Observer> = null

/**
 * 将多次更新合并为一次，延迟执行观察者直到回调结束。
 */
export function batch<T>(callback: () => T): T {
  if (BatchedObservers) {
    return callback()
  }

  BatchedObservers = new Set()
  const errors: unknown[] = []
  let result!: T
  try {
    result = callback()
  } catch (error) {
    errors.push(error)
  } finally {
    let iterations = 0
    while (BatchedObservers.size > 0) {
      if (++iterations > MAX_FLUSH_ITERATIONS) {
        errors.push(new Error(MAX_FLUSH_ITERATIONS_ERROR_MESSAGE))
        const pending = Array.from(BatchedObservers)
        BatchedObservers.clear()
        for (const observer of pending) {
          observer.state = ObserverState.SYNCED
        }
        break
      }

      const observers = Array.from(BatchedObservers)
      BatchedObservers.clear()

      for (const observer of observers) {
        try {
          syncObserver(observer)
        } catch (error) {
          errors.push(error)
        }
      }
    }

    BatchedObservers = null
  }

  if (errors.length === 1) {
    throw errors[0]
  }
  if (errors.length > 1) {
    throw new AggregateError(errors, BATCH_FLUSH_ERROR_MESSAGE)
  }

  return result
}

/**
 * 创建计算属性 (Computed)。
 */
export function createComputed<V>(
  getter: ComputedGetter<NoInfer<V> | undefined, V>,
): Computed<V>

export function createComputed<V>(
  getter: ComputedGetter<NoInfer<V> | undefined, V>,
  init: undefined,
  options: ComputedOptions<V>,
): Computed<V>

export function createComputed<V>(
  getter: ComputedGetter<NoInfer<V>, V>,
  init: V,
  options?: ComputedOptions<V>,
): Computed<V>

export function createComputed<V>(
  getter: ComputedGetter<NoInfer<V> | undefined, V>,
  init?: V,
  options?: ComputedOptions<V>,
): Computed<V> {
  let computing = false
  let value = init
  const equals = (options?.equals ?? DEFAULT_EQUALS) as EqualityFn<unknown>
  let initialized = init !== undefined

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
      const nextValue = getter(prevValue)
      const changed = !initialized || !equals(prevValue, nextValue)
      initialized = true
      value = nextValue
      if (changed) {
        trigger(computed)
      }
    }, true),
  ) as Computed<V>

  SignalRegistry.add(computed as unknown as object)
  ObserverRegistry.add(computed as unknown as object)
  ComputedRegistry.add(computed as unknown as object)

  return computed
}

/**
 * 创建一个观察者 (Observer)。
 *
 * @param callback 副作用函数
 * @param lazy 是否延迟执行，默认 `false` 立即执行
 */
export function createObserver(callback: VoidFunction, lazy = false): Observer {
  const observer = Object.assign(createScope(), {
    callback,
    [SIGNALS]: null,
    state: ObserverState.STALE,
  }) as Observer

  ObserverRegistry.add(observer as unknown as object)

  if (!lazy) {
    runObserver(observer)
  }
  return observer
}

/**
 * 创建作用域，用于管理子作用域和清理函数生命周期。
 *
 * @param detached 是否独立于父作用域，默认 `false` 自动挂载到父作用域
 *
 * @example
 * ```ts
 * // 挂载到父作用域，父销毁时自动清理
 * const scope = createScope()
 *
 * // 独立作用域，需手动 dispose
 * const detached = createScope(true)
 * ```
 */
export function createScope(detached = false): Scope {
  const scope: Scope = {
    children: null,
    disposers: null,
    level: !detached && ActiveScope ? ActiveScope.level + 1 : 0,
    parent: !detached ? ActiveScope : null,
  }
  if (!detached && ActiveScope) {
    ActiveScope.children = ActiveScope.children ?? new Set()
    ActiveScope.children.add(scope)
  }
  return scope
}

/**
 * 销毁作用域，递归清理子作用域并执行清理函数。
 * 如果是观察者，还会断开其与所有信号的连接。
 */
export function dispose(scope: Scope): void {
  disposeInternal(scope, true)
}

export function isComputed(value: unknown): value is Computed<unknown> {
  return value instanceof Object && ComputedRegistry.has(value as object)
}

export function isObserver(value: unknown): value is Observer {
  return value instanceof Object && ObserverRegistry.has(value as object)
}

export function isSignal(value: unknown): value is Signal<unknown> {
  return value instanceof Function && SignalRegistry.has(value as object)
}

export function isStoreNode(value: unknown): value is StoreNode<unknown> {
  return value instanceof Function && StoreNodeRegistry.has(value as object)
}

/**
 * 注册一个在作用域销毁时运行的清理函数。
 * 如果当前不存在活动作用域，则为 no-op。
 */
export function onDispose(disposer: VoidFunction): void {
  if (ActiveScope) {
    ;(ActiveScope.disposers ?? (ActiveScope.disposers = [])).push(disposer)
  }
}

/**
 * 在非追踪模式下读取信号当前值。
 */
export function peek<V>(signal: Getter<V>): V {
  return untrack(signal)
}

/**
 * 执行观察者的回调，并在此期间收集依赖。
 */
export function runObserver(observer: Observer): void {
  batch(() => {
    disposeInternal(observer, false)

    const prevTrackingObserver = TrackingObserver
    TrackingObserver = observer
    try {
      runWithScope(observer, observer.callback)
    } finally {
      TrackingObserver = prevTrackingObserver
    }
  })
}

/**
 * 在指定作用域内执行函数。
 *
 * 在执行期间，所有创建的 Scope 和 onCleanup 注册的函数
 * 都会归属于该作用域。执行结束后自动恢复原来的作用域。
 * 仅保证同步区间内的作用域绑定，不跨 `await` 自动传播。
 *
 * @param scope 要在其内执行的目标作用域
 * @param callback 要执行的函数
 * @returns 函数的返回值
 */
export function runWithScope<T>(scope: Scope, callback: () => T): T {
  const prevActiveScope = ActiveScope
  ActiveScope = scope
  try {
    return callback()
  } finally {
    ActiveScope = prevActiveScope
  }
}

/**
 * 同步观察者及其依赖。
 *
 * 向上遍历祖先，从顶层开始向下同步。对于 `UNRESOLVED` 状态的观察者，
 * 会先递归地同步其依赖项（特别是 `Computed`），以确定自身是否需要重新执行，从而避免不必要的计算。
 */
export function syncObserver(observer: Observer): void {
  if (observer.state === ObserverState.SYNCED) return

  const ancestors: Observer[] = [observer]
  let parent = observer.parent
  while (
    parent &&
    isObserver(parent) &&
    parent.state !== ObserverState.SYNCED
  ) {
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
        let ancestorOfCurrent: Scope = current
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
 * 跟踪一个信号。如果存在 `TrackingObserver`，则建立依赖关系。
 */
export function track(signal: Signal<unknown>): void {
  if (TrackingObserver) {
    const observers = signal[OBSERVERS] ?? (signal[OBSERVERS] = new Set())
    observers.add(TrackingObserver)

    const signals =
      TrackingObserver[SIGNALS] ?? (TrackingObserver[SIGNALS] = new Set())
    signals.add(signal)

    const parent = (signal as StoreNode<unknown>)[PARENT]
    if (parent) {
      track(parent)
    }
  }
}

/**
 * 触发信号更新。
 *
 * 将直接依赖此信号的观察者标记为 `STALE`，间接依赖的（通过 Computed）标记为 `UNRESOLVED`，
 * 并调度普通观察者准备执行。
 * 允许传入 `Computed`；其行为是传播状态并入队下游观察者，不保证立即执行。
 */
export function trigger(signal: Signal<unknown>): void {
  if (signal[OBSERVERS]) {
    const observers = new Set<Observer>()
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
      signal: Signal<unknown>,
      state: ObserverState.STALE | ObserverState.UNRESOLVED,
    ) {
      signal[OBSERVERS]?.forEach((observer) => {
        if (observer.state === ObserverState.SYNCED) {
          observer.state = state
          if (isComputed(observer)) {
            traverse(observer, ObserverState.UNRESOLVED)
          } else {
            observers.add(observer)
          }
        } else if (observer.state === ObserverState.UNRESOLVED) {
          observer.state = state
        }
      })
    }

    traverse(signal, ObserverState.STALE)

    batch(() => {
      for (const observer of observers) {
        BatchedObservers?.add(observer)
      }
    })
  }
}

/**
 * 在一个非追踪的上下文中执行函数，期间读取的信号不会成为依赖。
 * 仅保证同步区间内禁用追踪，不跨 `await` 自动传播。
 */
export function untrack<T>(callback: () => T): T {
  const prevTracking = TrackingObserver
  TrackingObserver = null
  try {
    return callback()
  } finally {
    TrackingObserver = prevTracking
  }
}

/**
 * 监听 source 的值变化，并在变化时执行回调。
 *
 * 默认不立即执行回调；若 `immediate` 为 `true`，会在首次求值后立即执行一次，
 * 此时 `prev` 为 `undefined`。
 */
export function watch<V>(
  source: Getter<V>,
  callback: (value: V, prev: undefined | V) => void,
  options?: WatchOptions<V>,
): Observer {
  const equals = (options?.equals ?? DEFAULT_EQUALS) as EqualityFn<unknown>
  let initialized = false
  let prevValue!: V

  return createObserver(() => {
    const nextValue = source()

    if (!initialized) {
      initialized = true
      prevValue = nextValue
      if (options?.immediate) {
        untrack(() => {
          callback(nextValue, undefined)
        })
      }
      return
    }

    if (!equals(prevValue, nextValue)) {
      const prev = prevValue
      prevValue = nextValue
      untrack(() => {
        callback(nextValue, prev)
      })
    }
  })
}

function disposeInternal(scope: Scope, detachSelf: boolean): void {
  const errors: unknown[] = []

  function traverse(scope: Scope, detachSelf: boolean): void {
    if (detachSelf) {
      const parent = scope.parent
      if (parent?.children) {
        parent.children.delete(scope)
        if (parent.children.size === 0) {
          parent.children = null
        }
      }
      scope.parent = null
    }

    if (scope.children) {
      const children = Array.from(scope.children)
      scope.children = null

      for (const child of children) {
        try {
          traverse(child, true)
        } catch (error) {
          errors.push(error)
        }
      }
    }

    // 只有 Observer 才需要清理信号依赖
    if (isObserver(scope)) {
      if (scope[SIGNALS]) {
        for (const signal of scope[SIGNALS]) {
          signal[OBSERVERS]?.delete(scope)
        }
        scope[SIGNALS] = null
      }
      scope.state = ObserverState.SYNCED
    }

    if (scope.disposers) {
      const disposers = scope.disposers
      scope.disposers = null

      for (const disposer of disposers) {
        try {
          disposer()
        } catch (error) {
          errors.push(error)
        }
      }
    }
  }

  traverse(scope, detachSelf)

  if (errors.length > 0) {
    throw new AggregateError(errors, DISPOSE_ERROR_MESSAGE)
  }
}
