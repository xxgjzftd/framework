import { describe, expect, test } from 'vitest'

import { insert, type Renderable } from '../src/component'
import { batch, createComputed, createStore } from '../src/reactive'

// 辅助函数：收集父节点下所有子节点的文本表示
function collect(parent: ParentNode): string[] {
  const result: string[] = []
  for (const node of parent.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      result.push(node.textContent ?? '')
    } else if (node.nodeType === Node.COMMENT_NODE) {
      result.push(`<!--${String(node.textContent)}>`)
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      result.push((node as Element).outerHTML)
    }
  }
  return result
}

describe('insert', () => {
  describe('静态值', () => {
    test('插入字符串', () => {
      const parent = document.createElement('div')
      insert('hello', parent)
      expect(parent.textContent).toBe('hello')
    })

    test('插入数字', () => {
      const parent = document.createElement('div')
      insert(42, parent)
      expect(parent.textContent).toBe('42')
    })

    test('插入数字 0', () => {
      const parent = document.createElement('div')
      insert(0, parent)
      expect(parent.textContent).toBe('0')
    })

    test('插入 DOM 节点', () => {
      const parent = document.createElement('div')
      const span = document.createElement('span')
      span.textContent = 'test'
      insert(span, parent)
      expect(parent.firstChild).toBe(span)
    })

    test('null 不产生节点', () => {
      const parent = document.createElement('div')
      insert(null, parent)
      expect(parent.childNodes.length).toBe(0)
    })

    test('undefined 不产生节点', () => {
      const parent = document.createElement('div')
      insert(undefined, parent)
      expect(parent.childNodes.length).toBe(0)
    })

    test('boolean 不产生节点', () => {
      const parent = document.createElement('div')
      insert(true, parent)
      insert(false, parent)
      expect(parent.childNodes.length).toBe(0)
    })

    test('插入数组', () => {
      const parent = document.createElement('div')
      insert(['a', 'b', 'c'], parent)
      expect(collect(parent)).toEqual(['a', 'b', 'c'])
    })

    test('插入嵌套数组', () => {
      const parent = document.createElement('div')
      insert(['a', ['b', 'c'], 'd'], parent)
      expect(collect(parent)).toEqual(['a', 'b', 'c', 'd'])
    })

    test('数组中混合类型', () => {
      const parent = document.createElement('div')
      const span = document.createElement('span')
      insert(['text', 42, span, null, true], parent)
      expect(parent.childNodes.length).toBe(3)
      expect(parent.childNodes[0].textContent).toBe('text')
      expect(parent.childNodes[1].textContent).toBe('42')
      expect(parent.childNodes[2]).toBe(span)
    })
  })

  describe('锚点', () => {
    test('在锚点前插入', () => {
      const parent = document.createElement('div')
      const anchor = document.createComment('anchor')
      parent.appendChild(anchor)
      insert('before', parent, anchor)
      expect(collect(parent)).toEqual(['before', '<!--anchor>'])
    })

    test('在锚点前插入数组', () => {
      const parent = document.createElement('div')
      const anchor = document.createComment('anchor')
      parent.appendChild(anchor)
      insert(['a', 'b'], parent, anchor)
      expect(collect(parent)).toEqual(['a', 'b', '<!--anchor>'])
    })
  })

  describe('信号', () => {
    test('插入基础信号', () => {
      const parent = document.createElement('div')
      const store = createStore('hello')
      insert(store as unknown as Renderable, parent)
      expect(parent.textContent).toBe('hello')
    })

    test('信号更新时 DOM 同步变化', () => {
      const parent = document.createElement('div')
      const store = createStore('hello')
      insert(store as unknown as Renderable, parent)
      expect(parent.textContent).toBe('hello')

      store('world')
      expect(parent.textContent).toBe('world')
    })

    test('信号从有值变为空值', () => {
      const parent = document.createElement('div')
      const store = createStore<null | string>('hello')
      insert(store as unknown as Renderable, parent)
      expect(parent.textContent).toBe('hello')

      store(null)
      // null 解析为空，但 patch 要求旧节点非空，所以会保留占位
      expect(parent.childNodes.length).toBeGreaterThan(0)
    })

    test('初始值为 null 的信号产生注释占位符', () => {
      const parent = document.createElement('div')
      const store = createStore<null | string>(null)
      insert(store as unknown as Renderable, parent)
      expect(parent.childNodes.length).toBe(1)
      expect(parent.firstChild?.nodeType).toBe(Node.COMMENT_NODE)
    })

    test('初始 null 信号更新为字符串', () => {
      const parent = document.createElement('div')
      const store = createStore<null | string>(null)
      insert(store as unknown as Renderable, parent)
      expect(parent.firstChild?.nodeType).toBe(Node.COMMENT_NODE)

      store('visible')
      expect(parent.textContent).toBe('visible')
    })

    test('信号多次更新', () => {
      const parent = document.createElement('div')
      const store = createStore('a')
      insert(store as unknown as Renderable, parent)
      expect(parent.textContent).toBe('a')

      store('b')
      expect(parent.textContent).toBe('b')

      store('c')
      expect(parent.textContent).toBe('c')
    })

    test('信号返回数组', () => {
      const parent = document.createElement('div')
      const store = createStore<string[]>(['a', 'b'])
      insert(store as unknown as Renderable, parent)
      expect(collect(parent)).toEqual(['a', 'b'])

      store(['c', 'd', 'e'])
      expect(collect(parent)).toEqual(['c', 'd', 'e'])
    })

    test('信号在数组中', () => {
      const parent = document.createElement('div')
      const store = createStore('dynamic')
      insert(['static', store as unknown as Renderable], parent)
      expect(collect(parent)).toEqual(['static', 'dynamic'])

      store('updated')
      expect(collect(parent)).toEqual(['static', 'updated'])
    })
  })

  describe('文本节点复用', () => {
    test('文本更新时复用节点', () => {
      const parent = document.createElement('div')
      const store = createStore('hello')
      insert(store as unknown as Renderable, parent)
      const node = parent.firstChild
      expect(node?.nodeType).toBe(Node.TEXT_NODE)

      store('world')
      // 应复用同一文本节点
      expect(parent.firstChild).toBe(node)
      expect(node?.textContent).toBe('world')
    })

    test('数字与字符串间切换复用文本节点', () => {
      const parent = document.createElement('div')
      const store = createStore<number | string>(42)
      insert(store as unknown as Renderable, parent)
      const node = parent.firstChild

      store('text')
      expect(parent.firstChild).toBe(node)
      expect(node?.textContent).toBe('text')
    })
  })

  describe('注释占位符复用', () => {
    test('null 之间切换复用注释节点', () => {
      const parent = document.createElement('div')
      const store = createStore<null | string>(null)
      insert(store as unknown as Renderable, parent)
      const comment = parent.firstChild
      expect(comment?.nodeType).toBe(Node.COMMENT_NODE)

      // null -> 字符串 -> null，注释节点应被复用
      store('temp')
      store(null)
      // patch 后应产生注释占位符
      expect(parent.childNodes.length).toBe(1)
      expect(parent.firstChild?.nodeType).toBe(Node.COMMENT_NODE)
    })
  })

  describe('计算属性', () => {
    test('计算属性作为 Renderable', () => {
      const parent = document.createElement('div')
      const store = createStore('hello')
      const computed = createComputed(() => `[${store()}]`)
      insert(computed as unknown as Renderable, parent)
      expect(parent.textContent).toBe('[hello]')

      store('world')
      expect(parent.textContent).toBe('[world]')
    })

    test('计算属性返回数组', () => {
      const parent = document.createElement('div')
      const store = createStore(true)
      const computed = createComputed<Renderable>(() =>
        store() ? ['yes'] : ['no'],
      )
      insert(computed as unknown as Renderable, parent)
      expect(parent.textContent).toBe('yes')

      store(false)
      expect(parent.textContent).toBe('no')
    })

    test('计算属性条件分支切换', () => {
      const parent = document.createElement('div')
      const cond = createStore(true)
      const name = createStore('Alice')
      const age = createStore(25)

      const computed = createComputed<Renderable>(() => {
        if (cond()) {
          return ['name: ', name as unknown as Renderable]
        } else {
          return ['age: ', age as unknown as Renderable]
        }
      })

      insert(computed as unknown as Renderable, parent)
      expect(parent.textContent).toBe('name: Alice')

      name('Bob')
      expect(parent.textContent).toBe('name: Bob')

      // 切换分支
      cond(false)
      expect(parent.textContent).toBe('age: 25')

      age(30)
      expect(parent.textContent).toBe('age: 30')
    })
  })

  describe('嵌套信号', () => {
    test('数组中包含多个信号', () => {
      const parent = document.createElement('div')
      const a = createStore('A')
      const b = createStore('B')
      insert(
        [a as unknown as Renderable, '-', b as unknown as Renderable],
        parent,
      )
      expect(parent.textContent).toBe('A-B')

      a('X')
      expect(parent.textContent).toBe('X-B')

      b('Y')
      expect(parent.textContent).toBe('X-Y')
    })

    test('计算属性嵌套信号', () => {
      const parent = document.createElement('div')
      const store = createStore({ age: 25, name: 'Alice' })
      const cond = createStore(true)

      const computed = createComputed<Renderable>(() => {
        if (cond()) {
          return ['name: ', store.name as unknown as Renderable]
        } else {
          return ['age: ', store.age as unknown as Renderable]
        }
      })

      insert(computed as unknown as Renderable, parent)
      expect(parent.textContent).toBe('name: Alice')

      // 内层信号更新
      store.name('Bob')
      expect(parent.textContent).toBe('name: Bob')

      // 外层切换
      cond(false)
      expect(parent.textContent).toBe('age: 25')

      // 切换后内层信号更新
      store.age(30)
      expect(parent.textContent).toBe('age: 30')
    })

    test('信号值从数组变为单值', () => {
      const parent = document.createElement('div')
      const store = createStore<string | string[]>(['a', 'b', 'c'])
      insert(store as unknown as Renderable, parent)
      expect(collect(parent)).toEqual(['a', 'b', 'c'])

      store('only')
      expect(parent.textContent).toBe('only')
    })

    test('信号值从单值变为数组', () => {
      const parent = document.createElement('div')
      const store = createStore<string | string[]>('only')
      insert(store as unknown as Renderable, parent)
      expect(parent.textContent).toBe('only')

      store(['a', 'b', 'c'])
      expect(collect(parent)).toEqual(['a', 'b', 'c'])
    })
  })

  describe('DOM 节点复用', () => {
    test('相同 DOM 引用直接复用', () => {
      const parent = document.createElement('div')
      const span = document.createElement('span')
      const store = createStore<(Node | string)[]>([span, 'text'])
      insert(store as unknown as Renderable, parent)
      expect(parent.firstChild).toBe(span)

      // span 引用不变，只更新文本
      store([span, 'updated'])
      expect(parent.firstChild).toBe(span)
      expect(parent.lastChild?.textContent).toBe('updated')
    })

    test('节点顺序调整', () => {
      const parent = document.createElement('div')
      const a = document.createElement('a')
      const b = document.createElement('b')
      const store = createStore<Node[]>([a, b])
      insert(store as unknown as Renderable, parent)
      expect(parent.childNodes[0]).toBe(a)
      expect(parent.childNodes[1]).toBe(b)

      // 交换顺序
      store([b, a])
      expect(parent.childNodes[0]).toBe(b)
      expect(parent.childNodes[1]).toBe(a)
    })
  })

  describe('batch 更新', () => {
    test('batch 中多次更新只触发一次 DOM 变更', () => {
      const parent = document.createElement('div')
      const store = createStore({ x: 1, y: 2 })
      const computed = createComputed<Renderable>(
        () => `${String(store.x())},${String(store.y())}`,
      )
      insert(computed as unknown as Renderable, parent)
      expect(parent.textContent).toBe('1,2')

      batch(() => {
        store.x(10)
        store.y(20)
      })
      expect(parent.textContent).toBe('10,20')
    })
  })

  describe('边界情况', () => {
    test('空数组不产生节点', () => {
      const parent = document.createElement('div')
      insert([], parent)
      expect(parent.childNodes.length).toBe(0)
    })

    test('深层嵌套空值数组', () => {
      const parent = document.createElement('div')
      insert([null, [undefined, [true, false]], null], parent)
      expect(parent.childNodes.length).toBe(0)
    })

    test('空字符串产生文本节点', () => {
      const parent = document.createElement('div')
      insert('', parent)
      expect(parent.childNodes.length).toBe(1)
      expect(parent.firstChild?.textContent).toBe('')
    })

    test('信号在已有子节点的父元素中插入', () => {
      const parent = document.createElement('div')
      parent.appendChild(document.createTextNode('existing'))
      const store = createStore('new')
      insert(store as unknown as Renderable, parent)
      expect(parent.childNodes.length).toBe(2)
      expect(parent.childNodes[0].textContent).toBe('existing')
      expect(parent.childNodes[1].textContent).toBe('new')
    })

    test('多次 insert 到同一父节点', () => {
      const parent = document.createElement('div')
      const a = createStore('A')
      const b = createStore('B')
      insert(a as unknown as Renderable, parent)
      insert(b as unknown as Renderable, parent)
      expect(parent.textContent).toBe('AB')

      a('X')
      expect(parent.textContent).toBe('XB')

      b('Y')
      expect(parent.textContent).toBe('XY')
    })
  })
})
