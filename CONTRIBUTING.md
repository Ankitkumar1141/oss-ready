# Contributing to oss-ready

Thanks for contributing to `oss-ready`. Keep changes focused on one issue and dependency-free.

## Setup

Requires Node.js 20+.

```bash
git clone https://github.com/GreatJack12/oss-ready.git
cd oss-ready
npm test
```

## Guidelines

- **One issue per PR.** Link it with `Fixes #<number>`.
- **Zero runtime dependencies.** Use built-in Node and browser APIs only.
- **Keep shared logic in `src/checker.js`** so both the CLI (`bin/oss-ready.mjs`) and web app (`app.js`) stay in sync.
- **Add tests** in `tests/checker.test.mjs` for any new check, perk rule, or formatter change.
- **Run `npm test`** before opening a PR.
