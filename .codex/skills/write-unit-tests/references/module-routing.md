# Module Routing

Use this file to select the right context before writing tests.

## Global Context (Always Read)

- `docs/test/overview.md`
- `docs/test/policy/guidelines.md`
- `package.json`
- `vite.config.ts` (Vitest uses `happy-dom`)

## Module Playbooks

### `reactive` module (`src/reactive.ts`)

Read:

- `docs/architecture/modules/reactive.md`
- `docs/test/modules/reactive.md`
- `test/reactive.test.ts`

Priority:

- P0: `createStore`/`createComputed`/`createObserver` lifecycle and scheduling (`track`, `trigger`, `syncObserver`, `batch`, `untrack`)
- P1: edge cases (null or undefined, cycles, nested scopes, error recovery)
- P2: long-term regressions (dependency switching, unchanged computed values, old child-reference semantics)

Execution hints:

- Verify `ObserverState` transitions (`SYNCED`, `STALE`, `UNRESOLVED`).
- Ensure dependency cleanup before rerun.
- Add regression tests for historical bug patterns listed in the module spec.

### `render` module (`src/render.ts`)

Read:

- `docs/architecture/modules/render.md`
- `docs/test/modules/render.md`
- `test/render.test.ts`

Priority:

- P0: `insert` branches, signal-driven DOM updates, `attr`/`prop`/`on`, and `repeat` strategies
- P1: nested signals, anchor insertion, branch switching, reorder quality
- P2: patch reuse regressions (text node reuse, comment placeholders, keyed reuse)

Execution hints:

- Assert node reuse with `toBe` where required.
- Verify behavior with both static and reactive inputs.
- Keep anchor semantics correct when dynamic blocks coexist.

### `utils` module (`src/utils.ts`)

Read:

- `test/utils.test.ts`
- Optional architecture docs for caller context if behavior is unclear

Minimum coverage:

- Normal path
- Edge values
- Non-existent path handling
- Mixed object and array path behavior

## If Module Docs Do Not Exist

1. Follow `docs/test/policy/guidelines.md`.
2. Infer public behavior from exports and existing tests.
3. Create tests for core path, boundary, exception, and regression risk.
