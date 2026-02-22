# Render Runtime Contract

## Core model (IR + Range)

- Render input is first scanned into an internal IR tree:
  - `nil`, `text`, `node`, `list`, `sig`
- Runtime owns a tree of ranges (`Rng`), each range tracking:
  - `par` (parent), `tail` (right boundary), current `nodes`
  - child ranges (`kids`), segment layout (`seg`), observer cleanup (`stop`)
- Dynamic updates are unified through `sync(rng, ir)`:
  - build next plan from IR
  - patch DOM against current nodes inside range boundary
  - rebind segments to real patched nodes
  - retune child `tail` and re-arm signal observers

## Pipeline

- `scan(v, hold) -> Ir`
- `boot(par, tail, ir) -> Rng`
- `sync(rng, ir) -> void`
- `drop(rng) -> void`

## DOM ownership

- Nodes created and managed by `mount()` are owned by the render runtime.
- Do not manually add, remove, or reorder child nodes inside a mounted range.
- Manual DOM structure mutation inside a mounted range is unsupported behavior.

## Dev boundary check

- If `globalThis.__DEV__ === true`, the runtime validates mounted boundaries before patching.
- When an external mutation is detected, it throws:
  - `render boundary corrupted by external DOM mutation`
