---
name: write-unit-tests
description: Write, update, and review unit tests for this TypeScript framework using Vitest and happy-dom. Use when asked to add tests for changed code, fix failing or flaky tests, 补齐测试覆盖率, 建立回归测试, or translate docs/test policy and module specs into executable tests in test/*.test.ts.
---

# Write Unit Tests

## Overview

Write deterministic, behavior-focused unit tests that match this repository's testing policy and module-specific specs.

## Quick Start

1. Read `docs/test/overview.md`.
2. Read `docs/test/policy/guidelines.md`.
3. Read `references/module-routing.md` to select the right module playbook.
4. Open the matching `docs/test/modules/*.md`, architecture doc, and existing `test/*.test.ts`.
5. Implement or update tests, then run focused tests before the full suite.

## Workflow

1. Scope changes.
   - Identify changed production files in `src/`.
   - Map each changed module to its target test file and spec using `references/module-routing.md`.
2. Build a minimum case set before coding.
   - Cover core path, boundary conditions, exception path, and known regression risk.
   - Prioritize P0 cases first, then P1/P2 if requested or risk is high.
3. Implement tests in project style.
   - Keep files in `test/` and naming as `<module>.test.ts`.
   - Use top-level `describe` for module or API, nested `describe` for scenarios.
   - Name test cases as `在 <前提> 下，<行为> 应 <结果>`.
4. Keep tests deterministic and isolated.
   - Do not depend on real time delays or random values.
   - Mock only external boundaries, not core business logic.
   - Reset mock, spies, and timers after each test (usually `vi.restoreAllMocks()`).
5. Run verification.
   - Run focused file first: `npx vitest run test/<module>.test.ts`.
   - Run full suite: `npm run test`.
   - If tests fail, fix test quality issues first (flaky assumptions, over-coupling), then reassess product behavior.
6. Report with traceability.
   - Summarize what behavior was added or changed.
   - List exact files touched and test commands executed.
   - State any untested risk or deferred P1/P2 items.

## Quality Bar

- Assert observable behavior, not internals.
- Prefer precise assertions (`toBe`, `toEqual`, `toThrow`, `toHaveBeenCalledTimes`).
- Split tests that hide failure causes.
- Keep new tests safe for parallel execution.
- Add regression cases for any bugfix.

## References

- Module routing and per-module playbooks: `references/module-routing.md`
- Final review checklist: `references/review-checklist.md`
