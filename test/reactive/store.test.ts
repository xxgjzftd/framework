import { describe, expect, test } from 'vitest'

import { CHILDREN, create, read, write } from '../../src/reactive/store'

describe('create', () => {
  test('创建基础类型 store', () => {
    const store = create(1)
    expect(read(store)).toBe(1)
  })

  test('创建字符串类型 store', () => {
    const store = create('hello')
    expect(read(store)).toBe('hello')
  })

  test('创建对象类型 store', () => {
    const data = { a: 1, b: 2 }
    const store = create(data)
    expect(read(store)).toBe(data)
  })

  test('创建嵌套对象 store', () => {
    const data = { obj: { foo: 1, bar: 'test' } }
    const store = create(data)
    expect(read(store)).toBe(data)
  })
})

describe('read', () => {
  test('读取基础类型值', () => {
    const store = create(42)
    expect(read(store)).toBe(42)
  })

  test('读取对象值', () => {
    const obj = { name: 'test', count: 10 }
    const store = create(obj)
    expect(read(store)).toBe(obj)
  })

  test('读取嵌套属性值', () => {
    const data = { a: { b: { c: 'deep' } } }
    const store = create(data)
    expect(read(store.a)).toBe(data.a)
    expect(read(store.a.b)).toBe(data.a.b)
    expect(read(store.a.b.c)).toBe(data.a.b.c)
  })
})

describe('write', () => {
  test('写入基础类型值', () => {
    const store = create(1)
    write(store, 2)
    expect(read(store)).toBe(2)
  })

  test('使用函数更新值', () => {
    const store = create(10)
    write(store, (v) => v + 5)
    expect(read(store)).toBe(15)
  })

  test('写入嵌套属性', () => {
    const data = { a: 1, b: 2 }
    const store = create(data)
    write(store.a, 100)
    expect(read(store.a)).toBe(100)
    expect(read(store.b)).toBe(2)
  })

  test('子节点写入同步到父节点', () => {
    const data = { a: 1, b: 2 }
    const store = create(data)
    write(store.a, 999)
    expect(read(store).a).toBe(999)
  })
})

describe('proxy 行为', () => {
  test('惰性创建子节点', () => {
    const data = { x: 10, y: 20 }
    const store = create(data)
    expect(store[CHILDREN]).toBeUndefined()
    expect(read(store.x)).toBe(10)
    expect(store[CHILDREN]).toBeDefined()
    expect(store[CHILDREN]!.x).toBe(store.x)
    expect(store[CHILDREN]!.y).toBeUndefined()
  })

  test('子节点缓存 - 多次访问返回相同引用', () => {
    const data = { key: 'value' }
    const store = create(data)
    const first = store.key
    const second = store.key
    expect(first).toBe(second)
  })

  test('深层链式访问', () => {
    const data = { level1: { level2: { level3: { value: 'found' } } } }
    const store = create(data)
    expect(read(store.level1.level2.level3.value)).toBe('found')
  })
})

describe('边界情况', () => {
  test('null 值', () => {
    const store = create(null)
    expect(read(store)).toBe(null)
  })

  test('undefined 值', () => {
    const store = create(undefined)
    expect(read(store)).toBe(undefined)
  })

  test('数组支持', () => {
    const data = [1, 2, 3]
    const store = create(data)
    expect(read(store)).toBe(data)
    expect(read(store[0])).toBe(data[0])
  })

  test('覆盖整个对象', () => {
    const data = { old: 'value' }
    const store = create(data)
    const newData = { old: 'new' }
    write(store, newData)
    expect(read(store)).toBe(newData)
  })

  test('函数属性', () => {
    const data = { fn: () => 'test' }
    const store = create(data)
    expect(read(store.fn)).toBe(data.fn)
    expect(read(store.fn)()).toBe('test')
    const newFn = () => 'new'
    write(store.fn, (v) => newFn)
    expect(read(store.fn)).toBe(newFn)
    expect(read(store.fn)()).toBe('new')
  })
})
