import { createStore, type StoreNode } from './reactive'
import {
  cond,
  insert,
  type MaybeSignal,
  on,
  type ParentProps,
  prop,
  repeat,
} from './render'

interface Todo {
  completed: boolean
  id: number
  text: string
}

let nextId = 0

export function TodoApp() {
  const el = document.createElement('div')

  const todos = createStore<Todo[]>([])

  // 列表渲染：store-aware repeat，renderFn 接收 StoreNode<Todo>
  insert(TodoList({ todos }), el)

  // 添加按钮
  insert(
    Button({
      children: 'Add Todo',
      onClick: () => {
        todos((value) => [
          ...value,
          { completed: false, id: nextId++, text: `Todo ${String(nextId)}` },
        ])
      },
    }),
    el,
  )

  return el
}

function Button(props: ParentProps<{ onClick?: VoidFunction }>) {
  const el = document.createElement('button')

  insert(props.children, el)
  if (props.onClick) {
    el.addEventListener('click', props.onClick)
  }

  return el
}

/** 包装元素为删除线样式 */
function strikethrough(el: HTMLElement): HTMLElement {
  const s = document.createElement('s')
  s.appendChild(el)
  return s
}

function TodoItem(props: {
  completed: MaybeSignal<boolean>
  onToggle?: VoidFunction
  text: MaybeSignal<string>
}) {
  const li = document.createElement('li')

  const checkbox = document.createElement('input')
  prop(checkbox, 'type', 'checkbox')
  prop(checkbox, 'checked', props.completed)
  if (props.onToggle) on(checkbox, 'change', props.onToggle)
  insert(checkbox, li)

  // 条件渲染：已完成显示删除线
  const span = document.createElement('span')
  insert(props.text, span)
  insert(cond(props.completed, strikethrough(span), span), li)

  return li
}

function TodoList(props: { todos: StoreNode<Todo[]> }) {
  const el = document.createElement('ul')

  insert(
    repeat(
      props.todos,
      (todo) =>
        TodoItem({
          completed: todo.completed,
          onToggle: () => {
            todo.completed((v) => !v)
          },
          text: todo.text,
        }),
      (item) => item.id,
    ),
    el,
  )

  return el
}
