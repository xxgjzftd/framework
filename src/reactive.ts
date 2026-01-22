import { get, set } from './utils'

export const ROOT = Symbol('ROOT')
export const PATH = Symbol('PATH')
export const VALUE = Symbol('VALUE')
export const CHILDREN = Symbol('CHILDREN')
export const PARENT = Symbol('PARENT')
export const OBSERVERS = Symbol('OBSERVERS')
export const SIGNALS = Symbol('SIGNALS')
export const UPDATE = Symbol('UPDATE')
export const SELF = Symbol('SELF')
export const CLEANUPS = Symbol('CLEANUPS')

type Getter<V> = () => V
type Setter<V> = (value: V | ((value: V) => V)) => void
type Children<V> = V extends object ? { [K in keyof V]-?: StoreNode<V[K]> } : {}

/**
 * 可观察的信号
 */
interface Signal {
  [OBSERVERS]?: Set<Observer<any>>
}

/**
 * 响应式数据节点原始数据
 */
interface StoreNodeRaw<V> extends Signal, Function {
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
   * 当前节点在根节点上的路径
   *
   * 和 `[ROOT]` 属性配合使用，用于读写当前节点的值。
   * 根节点的 `[PATH]` 属性为空数组。
   */
  readonly [PATH]: readonly PropertyKey[]

  /**
   * 当前原始数据对应的代理数据
   */
  readonly [SELF]: StoreNode<V>

  /**
   * 当前节点的父节点
   *
   * `track(node)` 会递归触发 `track(node[PARENT])` 。
   */
  readonly [PARENT]?: StoreNode<unknown>

  /**
   * 当前节点的子节点
   *
   * 缓存已经创建的子节点。
   */
  [CHILDREN]?: Children<V>
}

/**
 * 响应式数据节点
 *
 * 访问代理数据的 `内部` 属性，相当于访问原始数据的同名属性。
 * 访问代理数据的 `非内部` 属性（也就是 `node[VALUE]` 的属性）时，会返回对应的 `StoreNode`。
 * 以无参方式调用代理数据时，返回当前节点的值，同时执行 `track(node)`。
 * 以有参方式调用代理数据时，写入当前节点的值，同时执行 `trigger(node)`。
 */
type StoreNode<V> = StoreNodeRaw<V> & {
  /**
   * 当前节点的值
   *
   * 根据 `[PATH]` 属性，从 `[ROOT]` 属性中动态获取。
   */
  readonly [VALUE]: V
} & Getter<V> &
  Setter<V> &
  Children<V>

const PASSTHROUGH_KEYS = new Set<PropertyKey>([
  ROOT,
  PATH,
  PARENT,
  CHILDREN,
  OBSERVERS,
])

const handler: ProxyHandler<StoreNodeRaw<unknown>> = {
  get(target, key, receiver) {
    if (PASSTHROUGH_KEYS.has(key)) {
      return target[key as keyof StoreNodeRaw<unknown>]
    }

    const root = target[ROOT]
    const path = target[PATH]
    if (key === VALUE) return get(root.value, path)

    target[CHILDREN] = target[CHILDREN] || {}
    const children = target[CHILDREN] as Record<PropertyKey, unknown>
    return (
      children[key] ||
      (children[key] = createStoreInternal(root, [...path, key], receiver))
    )
  },
  apply(target, _thisArg, args) {
    const self = target[SELF]
    if (args.length === 0) {
      track(self)
      return self[VALUE]
    } else {
      const prevValue = self[VALUE]

      let value = args[0]
      if (typeof value === 'function') {
        value = value(prevValue)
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
}

function createStoreInternal(
  root: { value: unknown },
  path: PropertyKey[],
  parent?: StoreNode<unknown>,
): StoreNode<unknown> {
  // Proxy 的 apply trap 只对函数目标有效，所以需要用函数作为目标
  const node = Object.assign(() => {}, {
    [ROOT]: root,
    [PATH]: path,
    [SELF]: null!,
    [PARENT]: parent,
  }) as StoreNodeRaw<unknown>
  const proxy = new Proxy(node, handler) as unknown as StoreNode<unknown>
  // 初始化 `[SELF]` 属性，因为 `[SELF]` 属性是只读的，所以需要断言来临时绕过只读检查
  ;(node as { [SELF]: StoreNode<unknown> })[SELF] = proxy
  return proxy
}

export function createStore<R>(source: R): StoreNode<R> {
  return createStoreInternal({ value: source }, []) as StoreNode<R>
}

interface Observer<V> {
  [VALUE]: V
  [SIGNALS]?: Set<Signal>
  [UPDATE]: ObserverUpdateFunction<V>
  [CLEANUPS]?: (() => void)[]
}

type ObserverUpdateFunction<P, N extends P = P> = (prev: P) => N

export let ActiveObserver: Observer<any> | null = null
export let PendingObservers: Set<Observer<any>> | null = null

export function createObserver<V>(
  update: ObserverUpdateFunction<NoInfer<V> | undefined, V>,
): Observer<V>
export function createObserver<V>(
  update: ObserverUpdateFunction<NoInfer<V>, V>,
  init: V,
): Observer<V>
export function createObserver<V>(
  update: ObserverUpdateFunction<NoInfer<V> | undefined, V>,
  init?: V,
): Observer<V> {
  return { [UPDATE]: update, [VALUE]: init } as Observer<V>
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

export function onCleanup(fn: () => void): void {
  if (ActiveObserver) {
    ;(ActiveObserver[CLEANUPS] ?? (ActiveObserver[CLEANUPS] = [])).push(fn)
  }
}

export function cleanObserver(observer: Observer<any>): void {
  if (observer[CLEANUPS]) {
    for (const fn of observer[CLEANUPS]!) {
      fn()
    }
    observer[CLEANUPS] = undefined
  }
  if (observer[SIGNALS]) {
    for (const store of observer[SIGNALS]!) {
      store[OBSERVERS]?.delete(observer)
    }
    observer[SIGNALS] = undefined
  }
}

export function runObserver(observer: Observer<any>): void {
  cleanObserver(observer)
  const prevActiveObserver = ActiveObserver
  ActiveObserver = observer
  try {
    observer[VALUE] = observer[UPDATE](observer[VALUE])
  } finally {
    ActiveObserver = prevActiveObserver
  }
}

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

export function untrack<T>(fn: () => T): T {
  const prevActiveObserver = ActiveObserver
  ActiveObserver = null
  try {
    return fn()
  } finally {
    ActiveObserver = prevActiveObserver
  }
}

/**
 * 计算属性
 *
 * 计算属性是一个 `Observer`，它依赖的响应式数据（可能是 `StoreNode` 或其他 `Computed`）发生变化时，会自动重新计算。
 * 同时又是一个 `Observable`，可以被其他 `Observer` 依赖。
 * 当计算属性的值变化时，会触发所有依赖该计算属性的 `Observer`。
 * 调用计算属性时，返回计算属性的值，同时执行 `track(computed)`。
 */
interface Computed<V> extends Observer<V>, Signal, Getter<V> {}

export function createComputed<V>(
  getter: ObserverUpdateFunction<NoInfer<V> | undefined, V>,
): Computed<V>
export function createComputed<V>(
  getter: ObserverUpdateFunction<NoInfer<V>, V>,
  init: V,
): Computed<V>
export function createComputed<V>(
  getter: ObserverUpdateFunction<NoInfer<V> | undefined, V>,
  init?: V,
): Computed<V> {
  let initialized = false
  let computing = false

  const observer = createObserver((prev: V | undefined) => {
    const value = getter(prev)
    if (value !== prev) {
      // 先更新值，再触发下游 observer
      computed[VALUE] = value
      trigger(computed)
    }
    return value
  }, init)
  const computed = Object.assign(() => {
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
    return computed[VALUE]
  }, observer) as Computed<V>

  return computed
}
