import type { ParentProps } from './render'

import { createEffect, isSignal } from './reactive'

type ButtonProps = ParentProps<{ onClick?: VoidFunction }>

function Button(props: ButtonProps) {
  const el = document.createElement('button')

  if (isSignal(props.children)) {
    createEffect(() => {
      el.appendChild(props?.children())
    })
  }

  return el
}
