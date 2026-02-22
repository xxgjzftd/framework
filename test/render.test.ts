import { describe, expect, test } from 'vitest'

import {
  batch,
  createComputed,
  createScope,
  createStore,
  dispose,
  runWithScope,
} from '../src/reactive'
import {
  attr,
  cond,
  mount,
  on,
  prop,
  type Renderable,
  repeat,
} from '../src/render'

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

function setDev(value: boolean | undefined): VoidFunction {
  const g = globalThis as { __DEV__?: boolean }
  const old = g.__DEV__

  if (value === undefined) {
    Reflect.deleteProperty(g, '__DEV__')
  } else {
    g.__DEV__ = value
  }

  return () => {
    if (old === undefined) {
      Reflect.deleteProperty(g, '__DEV__')
    } else {
      g.__DEV__ = old
    }
  }
}

describe('mount-core', () => {
  describe('静态值', () => {
    test('插入字符串', () => {
      const parent = document.createElement('div')
      mount(parent, 'hello')
      expect(parent.textContent).toBe('hello')
    })

    test('插入数字', () => {
      const parent = document.createElement('div')
      mount(parent, 42)
      expect(parent.textContent).toBe('42')
    })

    test('插入数字 0', () => {
      const parent = document.createElement('div')
      mount(parent, 0)
      expect(parent.textContent).toBe('0')
    })

    test('插入 DOM 节点', () => {
      const parent = document.createElement('div')
      const span = document.createElement('span')
      span.textContent = 'test'
      mount(parent, span)
      expect(parent.firstChild).toBe(span)
    })

    test('null 不产生节点', () => {
      const parent = document.createElement('div')
      mount(parent, null)
      expect(parent.childNodes.length).toBe(0)
    })

    test('undefined 不产生节点', () => {
      const parent = document.createElement('div')
      mount(parent, undefined)
      expect(parent.childNodes.length).toBe(0)
    })

    test('boolean 不产生节点', () => {
      const parent = document.createElement('div')
      mount(parent, true)
      mount(parent, false)
      expect(parent.childNodes.length).toBe(0)
    })

    test('插入数组', () => {
      const parent = document.createElement('div')
      mount(parent, ['a', 'b', 'c'])
      expect(collect(parent)).toEqual(['a', 'b', 'c'])
    })

    test('插入嵌套数组', () => {
      const parent = document.createElement('div')
      mount(parent, ['a', ['b', 'c'], 'd'])
      expect(collect(parent)).toEqual(['a', 'b', 'c', 'd'])
    })

    test('数组中混合类型', () => {
      const parent = document.createElement('div')
      const span = document.createElement('span')
      mount(parent, ['text', 42, span, null, true])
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
      mount(parent, 'before', anchor)
      expect(collect(parent)).toEqual(['before', '<!--anchor>'])
    })

    test('在锚点前插入数组', () => {
      const parent = document.createElement('div')
      const anchor = document.createComment('anchor')
      parent.appendChild(anchor)
      mount(parent, ['a', 'b'], anchor)
      expect(collect(parent)).toEqual(['a', 'b', '<!--anchor>'])
    })

    test('signal update should stay before anchor', () => {
      const parent = document.createElement('div')
      const anchor = document.createComment('anchor')
      parent.appendChild(anchor)

      const source = createStore<Renderable>('A')
      mount(parent, source, anchor)

      const span = document.createElement('span')
      span.textContent = 'X'
      source(span)

      expect(parent.childNodes[0]).toBe(span)
      expect(parent.childNodes[1]).toBe(anchor)
    })
  })

  describe('信号', () => {
    test('插入基础信号', () => {
      const parent = document.createElement('div')
      const store = createStore('hello')
      mount(parent, store)
      expect(parent.textContent).toBe('hello')
    })

    test('信号更新时 DOM 同步变化', () => {
      const parent = document.createElement('div')
      const store = createStore('hello')
      mount(parent, store)
      expect(parent.textContent).toBe('hello')

      store('world')
      expect(parent.textContent).toBe('world')
    })

    test('信号从有值变为空值', () => {
      const parent = document.createElement('div')
      const store = createStore<null | string>('hello')
      mount(parent, store)
      expect(parent.textContent).toBe('hello')

      store(null)
      // null 解析为空，但 patch 要求旧节点非空，所以会保留占位
      expect(parent.childNodes.length).toBeGreaterThan(0)
    })

    test('初始值为 null 的信号产生注释占位符', () => {
      const parent = document.createElement('div')
      const store = createStore<null | string>(null)
      mount(parent, store)
      expect(parent.childNodes.length).toBe(1)
      expect(parent.firstChild?.nodeType).toBe(Node.COMMENT_NODE)
    })

    test('初始 null 信号更新为字符串', () => {
      const parent = document.createElement('div')
      const store = createStore<null | string>(null)
      mount(parent, store)
      expect(parent.firstChild?.nodeType).toBe(Node.COMMENT_NODE)

      store('visible')
      expect(parent.textContent).toBe('visible')
    })

    test('信号多次更新', () => {
      const parent = document.createElement('div')
      const store = createStore('a')
      mount(parent, store)
      expect(parent.textContent).toBe('a')

      store('b')
      expect(parent.textContent).toBe('b')

      store('c')
      expect(parent.textContent).toBe('c')
    })

    test('信号返回数组', () => {
      const parent = document.createElement('div')
      const store = createStore<string[]>(['a', 'b'])
      mount(parent, store)
      expect(collect(parent)).toEqual(['a', 'b'])

      store(['c', 'd', 'e'])
      expect(collect(parent)).toEqual(['c', 'd', 'e'])
    })

    test('信号在数组中', () => {
      const parent = document.createElement('div')
      const store = createStore('dynamic')
      mount(parent, ['static', store])
      expect(collect(parent)).toEqual(['static', 'dynamic'])

      store('updated')
      expect(collect(parent)).toEqual(['static', 'updated'])
    })
  })

  describe('文本节点复用', () => {
    test('文本更新时复用节点', () => {
      const parent = document.createElement('div')
      const store = createStore('hello')
      mount(parent, store)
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
      mount(parent, store)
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
      mount(parent, store)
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
      mount(parent, computed)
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
      mount(parent, computed)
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
          return ['name: ', name]
        } else {
          return ['age: ', age]
        }
      })

      mount(parent, computed)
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
      mount(parent, [a, '-', b])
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
          return ['name: ', store.name]
        } else {
          return ['age: ', store.age]
        }
      })

      mount(parent, computed)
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
      mount(parent, store)
      expect(collect(parent)).toEqual(['a', 'b', 'c'])

      store('only')
      expect(parent.textContent).toBe('only')
    })

    test('信号值从单值变为数组', () => {
      const parent = document.createElement('div')
      const store = createStore<string | string[]>('only')
      mount(parent, store)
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
      mount(parent, store)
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
      mount(parent, store)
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
      mount(parent, computed)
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
      mount(parent, [])
      expect(parent.childNodes.length).toBe(0)
    })

    test('深层嵌套空值数组', () => {
      const parent = document.createElement('div')
      mount(parent, [null, [undefined, [true, false]], null])
      expect(parent.childNodes.length).toBe(0)
    })

    test('空字符串产生文本节点', () => {
      const parent = document.createElement('div')
      mount(parent, '')
      expect(parent.childNodes.length).toBe(1)
      expect(parent.firstChild?.textContent).toBe('')
    })

    test('信号在已有子节点的父元素中插入', () => {
      const parent = document.createElement('div')
      parent.appendChild(document.createTextNode('existing'))
      const store = createStore('new')
      mount(parent, store)
      expect(parent.childNodes.length).toBe(2)
      expect(parent.childNodes[0].textContent).toBe('existing')
      expect(parent.childNodes[1].textContent).toBe('new')
    })

    test('多次 mount 到同一父节点', () => {
      const parent = document.createElement('div')
      const a = createStore('A')
      const b = createStore('B')
      mount(parent, a)
      mount(parent, b)
      expect(parent.textContent).toBe('AB')

      a('X')
      expect(parent.textContent).toBe('XB')

      b('Y')
      expect(parent.textContent).toBe('XY')
    })
  })

  describe('回归用例', () => {
    test('在分支切换后，旧分支内层 signal 更新不应抛错', () => {
      const parent = document.createElement('div')
      const show = createStore(true)
      const inner = createStore('A')
      const branch = createComputed<Renderable>(() => (show() ? inner : null))

      mount(parent, branch)
      expect(parent.textContent).toBe('A')

      show(false)
      expect(parent.childNodes.length).toBe(1)

      expect(() => {
        inner('B')
      }).not.toThrow()
    })

    test('在节点被外部移除后，后续更新不应抛错', () => {
      const parent = document.createElement('div')
      const source = createStore('A')

      mount(parent, source)
      const node = parent.firstChild
      expect(node).not.toBeNull()
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      parent.removeChild(node!)

      expect(() => {
        source('B')
      }).not.toThrow()
    })

    test('updating an earlier mount should not cross a later sibling mount', () => {
      const parent = document.createElement('div')
      const a = createStore<Renderable>('A')
      const b = createStore<Renderable>('B')
      mount(parent, a)
      mount(parent, b)

      const span = document.createElement('span')
      span.textContent = 'X'
      a(span)

      expect(parent.childNodes[0]).toBe(span)
      expect(parent.childNodes[1].textContent).toBe('B')
    })

    test('child rerun before parent rerun should keep sync', () => {
      const parent = document.createElement('div')
      const show = createStore(true)
      const item = createStore<Renderable>('A')
      const view = createComputed<Renderable>(() =>
        show() ? ['P', item] : ['Q'],
      )

      mount(parent, view)
      expect(parent.textContent).toBe('PA')

      item(['A', 'B'])
      expect(parent.textContent).toBe('PAB')

      expect(() => {
        show(false)
      }).not.toThrow()
      expect(parent.textContent).toBe('Q')

      show(true)
      expect(parent.textContent).toBe('PAB')
    })

    test('nested updates should still unmount cleanly', () => {
      const parent = document.createElement('div')
      const show = createStore(true)
      const left = createStore<Renderable>('L')
      const right = createStore<Renderable>('R')
      const view = createComputed<Renderable>(() =>
        show() ? ['[', left, '-', right, ']'] : null,
      )

      const unmount = mount(parent, view)
      expect(parent.textContent).toBe('[L-R]')

      left(['L1', 'L2'])
      right(null)
      show(false)
      show(true)
      right('R2')
      expect(parent.textContent).toBe('[L1L2-R2]')

      unmount()
      expect(parent.childNodes.length).toBe(0)
    })

    test('deep nested updates should still dispose cleanly', () => {
      const parent = document.createElement('div')
      const scope = createScope(true)
      const a = createStore(true)
      const b = createStore(true)
      const c = createStore<Renderable>('C')
      const mid = createComputed<Renderable>(() => (b() ? ['<', c, '>'] : null))
      const top = createComputed<Renderable>(() => (a() ? ['A', mid] : ['Z']))

      runWithScope(scope, () => {
        mount(parent, top)
      })
      expect(parent.textContent).toBe('A<C>')

      c(['C1', 'C2'])
      b(false)
      b(true)
      a(false)
      a(true)
      expect(parent.textContent).toBe('A<C1C2>')

      dispose(scope)
      expect(parent.childNodes.length).toBe(0)
    })

    test('dev mode should throw when boundary is externally broken', () => {
      const reset = setDev(true)
      const parent = document.createElement('div')
      const source = createStore('A')

      try {
        mount(parent, source)
        const node = parent.firstChild
        expect(node).not.toBeNull()
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        parent.removeChild(node!)

        expect(() => {
          source('B')
        }).toThrow('render boundary corrupted by external DOM mutation')
      } finally {
        reset()
      }
    })

    test('non dev mode should skip boundary check', () => {
      const reset = setDev(undefined)
      const parent = document.createElement('div')
      const source = createStore('A')

      try {
        mount(parent, source)
        const node = parent.firstChild
        expect(node).not.toBeNull()
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        parent.removeChild(node!)

        expect(() => {
          source('B')
        }).not.toThrow()
      } finally {
        reset()
      }
    })
  })
})

describe('mount', () => {
  test('参数顺序为 parent, renderable, anchor', () => {
    const parent = document.createElement('div')
    const anchor = document.createComment('anchor')
    parent.appendChild(anchor)

    mount(parent, 'hello', anchor)

    expect(parent.textContent).toBe('hello')
    expect(parent.lastChild).toBe(anchor)
  })

  test('unmount 应移除已挂载节点并停止后续更新', () => {
    const parent = document.createElement('div')
    const source = createStore('A')

    const unmount = mount(parent, source)
    expect(parent.textContent).toBe('A')

    source('B')
    expect(parent.textContent).toBe('B')

    unmount()
    expect(parent.childNodes.length).toBe(0)

    expect(() => {
      source('C')
    }).not.toThrow()
    expect(parent.childNodes.length).toBe(0)
  })

  test('在作用域内 mount 时，父作用域 dispose 应自动 unmount', () => {
    const parent = document.createElement('div')
    const source = createStore('A')
    const scope = createScope(true)

    runWithScope(scope, () => {
      mount(parent, source)
    })

    expect(parent.textContent).toBe('A')

    dispose(scope)
    expect(parent.childNodes.length).toBe(0)

    expect(() => {
      source('B')
    }).not.toThrow()
    expect(parent.childNodes.length).toBe(0)
  })

  test('anchor must be a child of parent', () => {
    const parent = document.createElement('div')
    const other = document.createElement('div')
    const anchor = document.createComment('anchor')
    other.appendChild(anchor)

    expect(() => {
      mount(parent, 'x', anchor)
    }).toThrow('anchor is not a child of parent')
  })
})

describe('attr', () => {
  test('设置字符串属性', () => {
    const el = document.createElement('div')
    attr(el, 'id', 'test')
    expect(el.getAttribute('id')).toBe('test')
  })

  test('true 设置空字符串属性', () => {
    const el = document.createElement('input')
    attr(el, 'disabled', true)
    expect(el.hasAttribute('disabled')).toBe(true)
    expect(el.getAttribute('disabled')).toBe('')
  })

  test('false 移除属性', () => {
    const el = document.createElement('input')
    el.setAttribute('disabled', '')
    attr(el, 'disabled', false)
    expect(el.hasAttribute('disabled')).toBe(false)
  })

  test('null 移除属性', () => {
    const el = document.createElement('div')
    el.setAttribute('title', 'hello')
    attr(el, 'title', null)
    expect(el.hasAttribute('title')).toBe(false)
  })

  test('响应式更新属性', () => {
    const el = document.createElement('div')
    const cls = createStore('a')
    attr(el, 'class', cls)
    expect(el.getAttribute('class')).toBe('a')

    cls('b')
    expect(el.getAttribute('class')).toBe('b')
  })

  test('响应式切换布尔属性', () => {
    const el = document.createElement('input')
    const disabled = createStore(false)
    attr(el, 'disabled', disabled)
    expect(el.hasAttribute('disabled')).toBe(false)

    disabled(true)
    expect(el.hasAttribute('disabled')).toBe(true)

    disabled(false)
    expect(el.hasAttribute('disabled')).toBe(false)
  })
})

describe('cond', () => {
  test('静态 true 返回 whenTrue', () => {
    const parent = document.createElement('div')
    mount(parent, cond(true, 'yes', 'no'))
    expect(parent.textContent).toBe('yes')
  })

  test('静态 false 返回 whenFalse', () => {
    const parent = document.createElement('div')
    mount(parent, cond(false, 'yes', 'no'))
    expect(parent.textContent).toBe('no')
  })

  test('静态 false 无 whenFalse 时不渲染', () => {
    const parent = document.createElement('div')
    mount(parent, cond(false, 'yes'))
    expect(parent.childNodes.length).toBe(0)
  })

  test('响应式切换分支', () => {
    const parent = document.createElement('div')
    const flag = createStore(true)
    mount(parent, cond(flag, 'yes', 'no'))
    expect(parent.textContent).toBe('yes')

    flag(false)
    expect(parent.textContent).toBe('no')

    flag(true)
    expect(parent.textContent).toBe('yes')
  })

  test('分支含信号', () => {
    const parent = document.createElement('div')
    const flag = createStore(true)
    const name = createStore('Alice')
    mount(parent, cond(flag, name, 'hidden'))
    expect(parent.textContent).toBe('Alice')

    name('Bob')
    expect(parent.textContent).toBe('Bob')

    flag(false)
    expect(parent.textContent).toBe('hidden')
  })
})

describe('on', () => {
  test('注册事件监听器', () => {
    const el = document.createElement('button')
    let clicked = false
    const scope = createScope(true)
    runWithScope(scope, () => {
      on(el, 'click', () => {
        clicked = true
      })
    })
    el.click()
    expect(clicked).toBe(true)
  })

  test('作用域销毁后自动移除监听', () => {
    const el = document.createElement('button')
    let count = 0
    const scope = createScope(true)
    runWithScope(scope, () => {
      on(el, 'click', () => {
        count++
      })
      el.click()
      expect(count).toBe(1)
    })
    dispose(scope)
    el.click()
    expect(count).toBe(1)
  })
})

describe('prop', () => {
  test('设置静态属性', () => {
    const input = document.createElement('input')
    prop(input, 'type', 'checkbox')
    expect(input.type).toBe('checkbox')
  })

  test('响应式更新属性', () => {
    const input = document.createElement('input')
    const checked = createStore(false)
    prop(input, 'checked', checked)
    expect(input.checked).toBe(false)

    checked(true)
    expect(input.checked).toBe(true)

    checked(false)
    expect(input.checked).toBe(false)
  })

  test('响应式设置 value', () => {
    const input = document.createElement('input')
    const value = createStore('hello')
    prop(input, 'value', value)
    expect(input.value).toBe('hello')

    value('world')
    expect(input.value).toBe('world')
  })
})

describe('repeat', () => {
  describe('静态列表', () => {
    test('渲染静态数组', () => {
      const parent = document.createElement('ul')
      mount(parent, repeat(['a', 'b', 'c'], (item) => {
          const li = document.createElement('li')
          li.textContent = item
          return li
        }))
      expect(parent.children.length).toBe(3)
      expect(parent.textContent).toBe('abc')
    })
  })

  describe('store-aware 列表', () => {
    test('初始渲染', () => {
      const parent = document.createElement('ul')
      const todos = createStore([
        { id: 1, text: 'A' },
        { id: 2, text: 'B' },
      ])

      mount(parent, repeat(
          todos,
          (todo) => {
            const li = document.createElement('li')
            mount(li, todo.text)
            return li
          },
          (item) => item.id,
        ))

      expect(parent.children.length).toBe(2)
      expect(parent.textContent).toBe('AB')
    })

    test('添加元素', () => {
      const parent = document.createElement('ul')
      const todos = createStore([{ id: 1, text: 'A' }])

      mount(parent, repeat(
          todos,
          (todo) => {
            const li = document.createElement('li')
            mount(li, todo.text)
            return li
          },
          (item) => item.id,
        ))

      expect(parent.children.length).toBe(1)

      todos((v) => [...v, { id: 2, text: 'B' }])
      expect(parent.children.length).toBe(2)
      expect(parent.textContent).toBe('AB')
    })

    test('删除尾部元素', () => {
      const parent = document.createElement('ul')
      const todos = createStore([
        { id: 1, text: 'A' },
        { id: 2, text: 'B' },
      ])

      mount(parent, repeat(
          todos,
          (todo) => {
            const li = document.createElement('li')
            mount(li, todo.text)
            return li
          },
          (item) => item.id,
        ))

      expect(parent.children.length).toBe(2)

      todos([{ id: 1, text: 'A' }])
      expect(parent.children.length).toBe(1)
      expect(parent.textContent).toBe('A')
    })

    test('属性变化自动更新', () => {
      const parent = document.createElement('ul')
      const todos = createStore([
        { id: 1, text: 'A' },
        { id: 2, text: 'B' },
      ])

      mount(parent, repeat(
          todos,
          (todo) => {
            const li = document.createElement('li')
            mount(li, todo.text)
            return li
          },
          (item) => item.id,
        ))

      // 通过 store 细粒度更新，不触发列表重建
      todos[0].text('X')
      expect(parent.textContent).toBe('XB')
    })

    test('添加元素不重建已有节点', () => {
      const parent = document.createElement('ul')
      const todos = createStore([{ id: 1, text: 'A' }])

      mount(parent, repeat(
          todos,
          (todo) => {
            const li = document.createElement('li')
            mount(li, todo.text)
            return li
          },
          (item) => item.id,
        ))

      const firstLi = parent.children[0]

      todos((v) => [...v, { id: 2, text: 'B' }])
      // 第一个 li 应被复用
      expect(parent.children[0]).toBe(firstLi)
      expect(parent.children.length).toBe(2)
    })
  })

  describe('基于 key 列表', () => {
    test('初始渲染', () => {
      const parent = document.createElement('ul')
      const source = createStore([
        { id: 1, text: 'A' },
        { id: 2, text: 'B' },
      ])
      const items = createComputed(() => source())

      mount(parent, repeat(
          items,
          (item) => {
            const li = document.createElement('li')
            li.textContent = item.text
            return li
          },
          (item) => item.id,
        ))

      expect(parent.children.length).toBe(2)
      expect(parent.textContent).toBe('AB')
    })

    test('添加元素', () => {
      const parent = document.createElement('ul')
      const source = createStore([{ id: 1, text: 'A' }])
      const items = createComputed(() => source())

      mount(parent, repeat(
          items,
          (item) => {
            const li = document.createElement('li')
            li.textContent = item.text
            return li
          },
          (item) => item.id,
        ))

      const firstLi = parent.children[0]

      source((v) => [...v, { id: 2, text: 'B' }])
      expect(parent.children.length).toBe(2)
      expect(parent.textContent).toBe('AB')
      // 已有节点复用
      expect(parent.children[0]).toBe(firstLi)
    })

    test('删除元素', () => {
      const parent = document.createElement('ul')
      const source = createStore([
        { id: 1, text: 'A' },
        { id: 2, text: 'B' },
        { id: 3, text: 'C' },
      ])
      const items = createComputed(() => source())

      mount(parent, repeat(
          items,
          (item) => {
            const li = document.createElement('li')
            li.textContent = item.text
            return li
          },
          (item) => item.id,
        ))

      const secondLi = parent.children[1]

      // 删除第一个元素，保留 id=2 和 id=3
      source([
        { id: 2, text: 'B' },
        { id: 3, text: 'C' },
      ])
      expect(parent.children.length).toBe(2)
      expect(parent.textContent).toBe('BC')
      // id=2 节点复用
      expect(parent.children[0]).toBe(secondLi)
    })
  })
})
