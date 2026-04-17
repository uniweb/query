/**
 * @uniweb/query — filter-only DSL for selecting records from collections.
 *
 * Public surface:
 *
 *   parseQuery(whereString) → AST
 *   evaluate(ast, record) → boolean
 *   resolveQuery(queryDoc, collection) → filtered records
 *   prepareQuery(queryDoc) → queryDoc with cached AST
 *   QueryError — thrown on parse failure
 *
 * See docs/grammar.md (and README.md) for language reference.
 */

export { parseQuery } from './parser.js'
export { evaluate, getField } from './evaluator.js'
export { resolveQuery, prepareQuery } from './resolver.js'
export { QueryError } from './errors.js'
