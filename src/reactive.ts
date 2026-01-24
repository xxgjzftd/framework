import { get, set } from './utils'

export const ROOT = Symbol('ROOT')
export const PATH = Symbol('PATH')
export const VALUE = Symbol('VALUE')
export const SELF = Symbol('SELF')
export const PARENT = Symbol('PARENT')
export const CHILDREN = Symbol('CHILDREN')
export const OBSERVERS = Symbol('OBSERVERS')

export const SIGNALS = Symbol('SIGNALS')
export const CALLBACK = Symbol('CALLBACK')
export const CLEANUPS = Symbol('CLEANUPS')

type Children<V> = V extends object
  ? { [K in keyof V]-?: StoreNode<V[K]> }
  : object
type Getter<V> = () => V
type Setter<V> = (value: ((value: V) => V) | V) => void

/**
 * 可观察的信号
 */
interface Signal {
  [OBSERVERS]?: Set<Observer>
}

/**
 * 响应式数据节点
 *
 * 访问代理数据的 `内部` 属性，相当于访问原始数据的同名属性。
 * 访问代理数据的 `非内部` 属性（也就是 `node[VALUE]` 的属性）时，会返回对应的 `StoreNode`。
 * 以无参方式调用代理数据时，返回当前节点的值，同时执行 `track(node)`。
 * 以有参方式调用代理数据时，写入当前节点的值，同时执行 `trigger(node)`。
 */
type StoreNode<V> = {
  /**
   * 当前节点的值
   *
   * 根据 `[PATH]` 属性，从 `[ROOT]` 属性中动态获取。
   */
  readonly [VALUE]: V
} & Children<V> &
  Getter<V> &
  Setter<V> &
  StoreNodeRaw<V>

/**
 * 响应式数据节点原始数据
 */
interface StoreNodeRaw<V> extends Signal, VoidFunction {
  /**
   * 当前节点的子节点
   *
   * 缓存已经创建的子节点。
   */
  [CHILDREN]?: Children<V>

  /**
   * 当前节点的父节点
   *
   * `track(node)` 会递归触发 `track(node[PARENT])` 。
   */
  readonly [PARENT]?: StoreNode<unknown>

  /**
   * 当前节点在根节点上的路径
   *
   * 和 `[ROOT]` 属性配合使用，用于读写当前节点的值。
   * 根节点的 `[PATH]` 属性为空数组。
   */
  readonly [PATH]: readonly PropertyKey[]

  /**
   * 当前节点的根节点
   *
   * 和 `[PATH]` 属性配合使用，用于读写当前节点的值。
   * 所有子节点引用同一个 `[ROOT]` ，同时 `[ROOT]` 属性不可变，
   * 对根节点写入，做的是 `store[ROOT].value = newValue`，
   * 对非根节点写入，做的是 `set(store[ROOT].value, path, newValue)`。
   * 这样可以确保所有子节点永远引用同一个源数据。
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

interface Observer {
  [CALLBACK]: VoidFunction
  [CLEANUPS]?: VoidFunction[]
  [SIGNALS]?: Set<Signal>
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
  const node = Object.assign(() => {}, {
    [PARENT]: parent,
    [PATH]: path,
    [ROOT]: root,
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    [SELF]: null!,
  }) as StoreNodeRaw<unknown>
  const proxy = new Proxy(node, handler) as unknown as StoreNode<unknown>
  // 初始化 `[SELF]` 属性，因为 `[SELF]` 属性是只读的，所以需要断言来临时绕过只读检查
  ;(node as { [SELF]: StoreNode<unknown> })[SELF] = proxy
  return proxy
}

export let ActiveObserver: null | Observer = null
export let PendingObservers: null | Set<Observer> = null

/**
 * 计算属性
 *
 * 计算属性是一个 `Observer`，它依赖的响应式数据（可能是 `StoreNode` 或其他 `Computed`）发生变化时，会自动重新计算。
 * 同时又是一个 `Observable`，可以被其他 `Observer` 依赖。
 * 当计算属性的值变化时，会触发所有依赖该计算属性的 `Observer`。
 * 调用计算属性时，返回计算属性的值，同时执行 `track(computed)`。
 */
interface Computed<V> extends Getter<V>, Observer, Signal {}

type ComputedGetter<P, N extends P = P> = (prev: P) => N

export function batch<T>(fn: () => T): T {
  if (PendingObservers) {
    return fn()
  }

  PendingObservers = new Set()
  try {
    const result = fn()
    for (const observer of PendingObservers) {
      runObserver(observer)
    }
    return result
  } finally {
    PendingObservers = null
  }
}

export function cleanObserver(observer: Observer): void {
  if (observer[CLEANUPS]) {
    for (const cleanup of observer[CLEANUPS]) {
      cleanup()
    }
    observer[CLEANUPS] = undefined
  }
  if (observer[SIGNALS]) {
    for (const store of observer[SIGNALS]) {
      store[OBSERVERS]?.delete(observer)
    }
    observer[SIGNALS] = undefined
  }
}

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
  let initialized = false
  let computing = false
  let value = init

  const computed = Object.assign(
    () => {
      if (computing) {
        throw new Error('Circular dependency detected in computed')
      }
      if (!initialized) {
        initialized = true
        computing = true
        try {
          runObserver(computed)
        } finally {
          computing = false
        }
      }
      track(computed)
      return value
    },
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

export function createObserver(callback: VoidFunction): Observer {
  return { [CALLBACK]: callback }
}

export function onCleanup(cleanup: VoidFunction): void {
  if (ActiveObserver) {
    ;(ActiveObserver[CLEANUPS] ?? (ActiveObserver[CLEANUPS] = [])).push(cleanup)
  }
}

export function runObserver(observer: Observer): void {
  runWithObserver(observer, observer[CALLBACK])
}

export function runWithObserver(
  observer: Observer,
  callback: VoidFunction,
): void {
  cleanObserver(observer)
  const prevActiveObserver = ActiveObserver
  ActiveObserver = observer
  try {
    callback()
  } finally {
    ActiveObserver = prevActiveObserver
  }
}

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
export function trigger(signal: Signal): void {
  if (signal[OBSERVERS]) {
    const observers = Array.from(signal[OBSERVERS])
    for (const observer of observers) {
      if (PendingObservers) {
        PendingObservers.add(observer)
      } else {
        runObserver(observer)
      }
    }
  }
}
export function untrack<T>(fn: () => T): T {
  const prevActiveObserver = ActiveObserver
  ActiveObserver = null
  try {
    return fn()
  } finally {
    ActiveObserver = prevActiveObserver
  }
}
