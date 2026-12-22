# Development

## Requirements

- Node.js 22.22, 24.15, 26, or newer (CI uses 26)
- pnpm 12.30.1, as pinned in `package.json`
- current Chromium for the local E2E gate

## Install and run

```bash
pnpm install --frozen-lockfile
pnpm dev
```

## Gates

For a synthetic recurring-export exercise and a fresh-engine SQL replay, see
[Recurring export demo](RECURRING_EXPORT_DEMO.md). Run `pnpm demo:replay` to
check its September fixture without opening a browser.

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test:coverage
pnpm build
pnpm test:e2e
pnpm audit
```

`pnpm check` runs the first five commands. E2E is separate because it builds the
app and starts a local preview server. The preview sends the security headers
from `vercel.json`, so the browser tests run under the production content
security policy.

The test suite includes:

- unit coverage for file detection, SQL quoting and compilation, formula-safe
  projections, and standalone dashboard escaping;
- date, time, decimal, and nested values and recipe filters checked against the
  real DuckDB-Wasm engine;
- a full sample path from two sources through filter, join, chart, and export;
- real CSV, JSON, JSONL, Apache Parquet, and checkpointed DuckDB inputs;
- CSV dialect inspection for semicolon and headerless files plus explicit
  Latin-1 recovery;
- a generated 64 MiB CSV with a 250-row render cap;
- a 100,000-row DuckDB table with read-only catalog, bounded preview, disabled view execution, and no cross-origin requests;
- malformed JSON, spoofed Parquet, and spoofed DuckDB;
- CSV formula-injection payloads;
- Axe WCAG A and AA checks;
- narrow viewport overflow and browser console errors;
- loaded-session offline state and retained local results;
- a request listener proving that CSV, JSON, Parquet, and DuckDB workflows make
  no cross-origin requests.

## Release artifact

```bash
pnpm release:artifact
```

The command rebuilds the project and writes a deterministic static-site ZIP and
its SHA-256 checksum to `artifacts/`. Serve the extracted directory with any
static web server that supports SPA fallback for `/app`.

## Screenshot refresh

```bash
pnpm screenshots
```

This builds the application, starts a preview server, and captures the real
landing page and loaded sample workspace into `docs/assets`. It also updates the
Open Graph image in `public/og.png`.

## DuckDB-Wasm and its extensions

DuckDB-Wasm does not contain its JSON and Parquet readers. By default it
downloads them from `extensions.duckdb.org`, which the content security policy
blocks and the local-first promise rules out. The original signed files are
therefore kept in `public/duckdb-extensions/<engine version>/wasm_mvp/`, and the
engine verifies their signature when it loads them.

Extensions only work with the exact engine version they were built for. When
`@duckdb/duckdb-wasm` changes, replace the directory with the files for the
version that `SELECT version()` returns:

```bash
for name in json parquet; do
  curl -fO "https://extensions.duckdb.org/v1.4.3/wasm_mvp/${name}.duckdb_extension.wasm"
done
```

The npm `latest` tag of `@duckdb/duckdb-wasm` can point to a development build.
Use the newest version without a `-dev` suffix.

## Dependency policy

- Runtime dependencies should be few and directly justified.
- Versions that execute the local query engine are pinned exactly.
- Lockfile changes must pass install, audit, unit, browser, and production build
  gates.
- TypeScript stays on the newest version that `typescript-eslint` supports.
- Dependabot proposes weekly pnpm and GitHub Actions updates.
- No dependency may add telemetry or network access without an explicit product
  and privacy review.
