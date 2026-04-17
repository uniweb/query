/**
 * Recursive-descent parser for the @uniweb/query DSL.
 *
 * Input: a predicate string (the `where:` value from a query file).
 * Output: an AST that `evaluate()` walks against a record.
 *
 * Grammar (informally):
 *
 *   expr       := or_expr
 *   or_expr    := and_expr ('OR' and_expr)*
 *   and_expr   := not_expr ('AND' not_expr)*
 *   not_expr   := 'NOT' not_expr | primary
 *   primary    := '(' expr ')' | comparison | truthy
 *   comparison := field op value
 *               | field 'IN' '(' value_list ')'
 *               | field 'LIKE' string
 *               | field 'IS' ['NOT'] 'NULL'
 *   truthy     := identifier   (bare, not followed by an operator)
 *   op         := '=' | '!=' | '<' | '>' | '<=' | '>='
 *   value      := string | number | boolean | NULL
 *   value_list := value (',' value)*
 *
 * Operator precedence (lowest to highest): OR < AND < NOT < comparison.
 *
 * AST node shapes:
 *   { type: 'or',      children: [Node, ...] }
 *   { type: 'and',     children: [Node, ...] }
 *   { type: 'not',     child: Node }
 *   { type: 'compare', op, field, value }
 *   { type: 'in',      field, values: [Value, ...] }
 *   { type: 'like',    field, pattern: RegExp }
 *   { type: 'null',    field, negate: boolean }
 *   { type: 'truthy',  field }
 *
 * Field values are dotted path strings ('tenure.start').
 * Value types: string, number, boolean, null.
 */

import { tokenize } from './lexer.js'
import { QueryError } from './errors.js'

export function parseQuery(input) {
    if (typeof input !== 'string') {
        throw new QueryError('query predicate must be a string')
    }
    const trimmed = input.trim()
    if (trimmed === '') {
        throw new QueryError('empty query predicate')
    }

    const tokens = tokenize(input)
    const state = { tokens, pos: 0, input }
    const node = parseExpr(state)
    expect(state, 'eof', 'end of input')
    return node
}

// ---------------------------------------------------------------------------
// Pratt-style descent — one function per precedence level.
// ---------------------------------------------------------------------------

function parseExpr(state) {
    return parseOr(state)
}

function parseOr(state) {
    let node = parseAnd(state)
    while (peekKeyword(state, 'OR')) {
        consume(state)
        const right = parseAnd(state)
        node = flatten('or', node, right)
    }
    return node
}

function parseAnd(state) {
    let node = parseNot(state)
    while (peekKeyword(state, 'AND')) {
        consume(state)
        const right = parseNot(state)
        node = flatten('and', node, right)
    }
    return node
}

function parseNot(state) {
    if (peekKeyword(state, 'NOT')) {
        consume(state)
        return { type: 'not', child: parseNot(state) }
    }
    return parsePrimary(state)
}

function parsePrimary(state) {
    const tok = peek(state)

    if (tok.type === 'lparen') {
        consume(state)
        const node = parseExpr(state)
        expect(state, 'rparen', "')'")
        return node
    }

    if (tok.type === 'identifier') {
        return parseComparisonOrTruthy(state)
    }

    throw unexpected(state, tok, 'expected a field name or "("')
}

// ---------------------------------------------------------------------------
// Comparisons and bare-field truthy checks
// ---------------------------------------------------------------------------

function parseComparisonOrTruthy(state) {
    const fieldTok = consume(state)
    const field = fieldTok.value
    const next = peek(state)

    // field op value
    if (next.type === 'op') {
        consume(state)
        const valueNode = parseValue(state)
        return { type: 'compare', op: next.value, field, value: valueNode.value }
    }

    // field IN (value_list)
    if (peekKeyword(state, 'IN')) {
        consume(state)
        expect(state, 'lparen', "'(' after IN")
        const values = []
        values.push(parseValue(state).value)
        while (peek(state).type === 'comma') {
            consume(state)
            values.push(parseValue(state).value)
        }
        expect(state, 'rparen', "')' to close IN list")
        return { type: 'in', field, values }
    }

    // field LIKE 'pattern'
    if (peekKeyword(state, 'LIKE')) {
        consume(state)
        const patternTok = peek(state)
        if (patternTok.type !== 'string') {
            throw unexpected(state, patternTok, 'LIKE requires a string pattern')
        }
        consume(state)
        return {
            type: 'like',
            field,
            pattern: globToRegExp(patternTok.value),
            raw: patternTok.value,
        }
    }

    // field IS NULL | field IS NOT NULL
    if (peekKeyword(state, 'IS')) {
        consume(state)
        let negate = false
        if (peekKeyword(state, 'NOT')) {
            consume(state)
            negate = true
        }
        if (!peekKeyword(state, 'NULL')) {
            throw unexpected(state, peek(state), 'IS requires NULL (optionally NOT NULL)')
        }
        consume(state)
        return { type: 'null', field, negate }
    }

    // bare field — truthy check
    return { type: 'truthy', field }
}

function parseValue(state) {
    const tok = peek(state)
    if (tok.type === 'string') {
        consume(state)
        return { value: tok.value }
    }
    if (tok.type === 'number') {
        consume(state)
        return { value: tok.value }
    }
    if (tok.type === 'keyword') {
        if (tok.value === 'TRUE') {
            consume(state)
            return { value: true }
        }
        if (tok.value === 'FALSE') {
            consume(state)
            return { value: false }
        }
        if (tok.value === 'NULL') {
            consume(state)
            return { value: null }
        }
    }
    throw unexpected(state, tok, 'expected a value (string, number, boolean, or NULL)')
}

// ---------------------------------------------------------------------------
// Tree helpers
// ---------------------------------------------------------------------------

function flatten(type, left, right) {
    // Collapse nested same-type operators into a flat children array so
    // the evaluator can short-circuit over a list without recursing
    // through a pathological left-leaning tree for long `A AND B AND C`
    // chains.
    const children = []
    if (left.type === type) children.push(...left.children)
    else children.push(left)
    if (right.type === type) children.push(...right.children)
    else children.push(right)
    return { type, children }
}

// ---------------------------------------------------------------------------
// LIKE → regex
// ---------------------------------------------------------------------------

/**
 * Convert a shell-glob pattern to a RegExp. `*` matches any run of
 * characters; `?` matches exactly one. Every other regex metacharacter
 * is escaped literally. Matching is anchored (`^…$`) and case-sensitive.
 */
function globToRegExp(pattern) {
    let re = '^'
    for (const ch of pattern) {
        if (ch === '*') re += '.*'
        else if (ch === '?') re += '.'
        else re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&')
    }
    re += '$'
    return new RegExp(re)
}

// ---------------------------------------------------------------------------
// Token cursor utilities
// ---------------------------------------------------------------------------

function peek(state, offset = 0) {
    return state.tokens[state.pos + offset]
}

function consume(state) {
    return state.tokens[state.pos++]
}

function peekKeyword(state, keyword) {
    const tok = peek(state)
    return tok.type === 'keyword' && tok.value === keyword
}

function expect(state, type, label) {
    const tok = peek(state)
    if (tok.type !== type) {
        throw unexpected(state, tok, `expected ${label}`)
    }
    return consume(state)
}

function unexpected(state, tok, message) {
    const shown =
        tok.type === 'eof'
            ? 'end of input'
            : tok.type === 'string'
            ? `'${tok.value}'`
            : String(tok.value)
    return new QueryError(`${message}, got ${shown}`, {
        position: tok.position,
        input: state.input,
    })
}
