import { describe, expect, test } from 'vitest'

import { CHILDREN, createStore, readStore, writeStore } from '../src/reactive'

describe('createStore', () => {
  test('创建基础类型 store', () => {
    const store = createStore(1)
    expect(readStore(store)).toBe(1)
  })

  test('创建字符串类型 store', () => {
    const store = createStore('hello')
    expect(readStore(store)).toBe('hello')
  })

  test('创建对象类型 store', () => {
    const data = { a: 1, b: 2 }
    const store = createStore(data)
    expect(readStore(store)).toBe(data)
  })

  test('创建嵌套对象 store', () => {
    const data = { obj: { foo: 1, bar: 'test' } }
    const store = createStore(data)
    expect(readStore(store)).toBe(data)
  })
})

describe('readStore', () => {
  test('读取基础类型值', () => {
    const store = createStore(42)
    expect(readStore(store)).toBe(42)
  })

  test('读取对象值', () => {
    const obj = { name: 'test', count: 10 }
    const store = createStore(obj)
    expect(readStore(store)).toBe(obj)
  })

  test('读取嵌套属性值', () => {
    const data = { a: { b: { c: 'deep' } } }
    const store = createStore(data)
    expect(readStore(store.a)).toBe(data.a)
    expect(readStore(store.a.b)).toBe(data.a.b)
    expect(readStore(store.a.b.c)).toBe(data.a.b.c)
  })
})

describe('writeStore', () => {
  test('写入基础类型值', () => {
    const store = createStore(1)
    writeStore(store, 2)
    expect(readStore(store)).toBe(2)
  })

  test('使用函数更新值', () => {
    const store = createStore(10)
    writeStore(store, (v) => v + 5)
    expect(readStore(store)).toBe(15)
  })

  test('写入嵌套属性', () => {
    const data = { a: 1, b: 2 }
    const store = createStore(data)
    writeStore(store.a, 100)
    expect(readStore(store.a)).toBe(100)
    expect(readStore(store.b)).toBe(2)
  })

  test('子节点写入同步到父节点', () => {
    const data = { a: 1, b: 2 }
    const store = createStore(data)
    writeStore(store.a, 999)
    expect(readStore(store).a).toBe(999)
  })
})

describe('proxy 行为', () => {
  test('惰性创建子节点', () => {
    const data = { x: 10, y: 20 }
    const store = createStore(data)
    expect(store[CHILDREN]).toBeUndefined()
    expect(readStore(store.x)).toBe(10)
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
    expect(readStore(store.level1.level2.level3.value)).toBe('found')
  })
})

describe('边界情况', () => {
  test('null 值', () => {
    const store = createStore(null)
    expect(readStore(store)).toBe(null)
  })

  test('undefined 值', () => {
    const store = createStore(undefined)
    expect(readStore(store)).toBe(undefined)
  })

  test('数组支持', () => {
    const data = [1, 2, 3]
    const store = createStore(data)
    expect(readStore(store)).toBe(data)
    expect(readStore(store[0])).toBe(data[0])
  })

  test('覆盖整个对象', () => {
    const data = { old: 'value' }
    const store = createStore(data)
    const newData = { old: 'new' }
    writeStore(store, newData)
    expect(readStore(store)).toBe(newData)
  })

  test('函数属性', () => {
    const data = { fn: () => 'test' }
    const store = createStore(data)
    expect(readStore(store.fn)).toBe(data.fn)
    expect(readStore(store.fn)()).toBe('test')
    const newFn = () => 'new'
    writeStore(store.fn, (v) => newFn)
    expect(readStore(store.fn)).toBe(newFn)
    expect(readStore(store.fn)()).toBe('new')
  })
})
