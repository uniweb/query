/**
 * High-level helpers that tie parsing and evaluation together into the
 * YAML-query-file workflow.
 *
 *   resolveQuery(queryDoc, collection) → filtered records
 *
 * Parses `queryDoc.where` (cached if a parsed AST is already attached),
 * then runs `evaluate` over every record in `collection` and returns
 * those that match in source order.
 */

import { parseQuery } from './parser.js'
import { evaluate } from './evaluator.js'
import { QueryError } from './errors.js'

/**
 * Resolve a query against a collection.
 *
 * @param {Object} queryDoc - Parsed YAML query file. Must include
 *   `name`, `source`, and `where`. Everything else is consumer metadata
 *   and is ignored here.
 * @param {Array<Object>} collection - The records to filter.
 * @returns {Array<Object>} records for which the predicate is truthy.
 */
export function resolveQuery(queryDoc, collection) {
    if (!queryDoc || typeof queryDoc !== 'object') {
        throw new QueryError('query document must be an object')
    }
    if (typeof queryDoc.where !== 'string') {
        throw new QueryError(`query "${queryDoc.name || '(unnamed)'}" is missing a where clause`)
    }
    if (!Array.isArray(collection)) {
        throw new QueryError(`collection for query "${queryDoc.name || '(unnamed)'}" is not an array`)
    }

    const ast = queryDoc.__ast || parseQuery(queryDoc.where)
    return collection.filter((record) => evaluate(ast, record))
}

/**
 * Parse a query document at read-time so syntax errors surface at the
 * collection loader rather than on first render. The returned object
 * is a shallow copy with a `__ast` field holding the parsed AST.
 *
 * Consumers that call `resolveQuery` with the returned object will skip
 * re-parsing on every call.
 */
export function prepareQuery(queryDoc) {
    if (!queryDoc || typeof queryDoc !== 'object') {
        throw new QueryError('query document must be an object')
    }
    if (typeof queryDoc.where !== 'string') {
        throw new QueryError(`query "${queryDoc.name || '(unnamed)'}" is missing a where clause`)
    }
    const ast = parseQuery(queryDoc.where)
    return { ...queryDoc, __ast: ast }
}
