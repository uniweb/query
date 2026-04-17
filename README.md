# @uniweb/query

Filter-only DSL for selecting records from collections. A query is a predicate; running it over a collection returns the matching records.

```js
import { resolveQuery } from '@uniweb/query'

const query = {
    name: 'Tenured Biology Professors',
    source: 'members',
    where: "rank = 'professor' AND department = 'biology' AND tenured",
}

const tenured = resolveQuery(query, collections.members)
```

## What it is

A small predicate language. `WHERE` clauses only — equality, comparison, set membership, pattern match, boolean composition. The evaluator walks a record against the predicate and returns `true` or `false`; `resolveQuery` does that across a collection and returns the matches.

## What it isn't

- No projection (`SELECT a, b`). Records come back whole.
- No aggregation (`COUNT`, `SUM`, `GROUP BY`). Compute in JS after filtering.
- No joins, no subqueries, no `ORDER BY`/`LIMIT` (v1).

Keeps the language tiny and author-friendly. The bigger SQL surface is intentionally out of scope.

## Syntax

```
rank = 'professor' AND tenured
rank IN ('associate', 'full') AND department = 'biology'
name LIKE 'D*'
tenure_start >= 2015
supervisor_of IS NOT NULL
NOT emeritus AND active
```

- **Operators:** `=`, `!=`, `<`, `>`, `<=`, `>=`, `IN`, `LIKE`, `IS NULL`, `IS NOT NULL`, `AND`, `OR`, `NOT`.
- **Precedence** (low→high): `OR` < `AND` < `NOT` < comparison.
- **LIKE wildcards** are shell glob: `*` (any run) and `?` (one char). Chosen for easy use in YAML without escaping.
- **Dotted paths** descend into nested objects: `tenure.start = 2015`.
- **Dates** — ISO-date strings (`'2015-01-01'`) compare as dates in `<` / `>`.
- **Bare field** is a truthy check: `tenured` matches any truthy value.
- **Strings** use single quotes only. Numbers and booleans unquoted.

## YAML query file

```yaml
name: Tenured Biology Professors
description: All tenured professors in the Department of Biology
source: members
where: "rank = 'professor' AND department = 'biology' AND tenured"
```

Required fields: `name`, `source`, `where`. Everything else is metadata for consumers to display.

## API

```js
import {
    parseQuery,      // (whereString) → AST
    evaluate,        // (ast, record) → boolean
    resolveQuery,    // (queryDoc, collection) → matching records
    QueryError,      // thrown on parse failure
} from '@uniweb/query'
```

`parseQuery` throws `QueryError` on bad syntax; `evaluate` returns `false` silently on type mismatches. Use at-read-time parsing for saved queries so broken query files surface early.

## Conventions

ESM only. No build step. No runtime dependencies. Node ≥ 20.19. Matches the rest of the `@uniweb/*` framework: no semicolons, single quotes, 4-space indent.
