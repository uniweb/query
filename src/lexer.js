/**
 * Tokenizer for the @uniweb/query DSL.
 *
 * Emits a flat array of tokens. Keywords (AND, OR, NOT, IN, LIKE, IS,
 * NULL, TRUE, FALSE) are case-insensitive and recognized at lex time.
 * Identifiers are case-sensitive and support dotted paths via the
 * '.' character (e.g., `tenure.start`).
 *
 * Token shape: { type, value, position }
 *
 * Types:
 *   - keyword      AND | OR | NOT | IN | LIKE | IS | NULL | TRUE | FALSE
 *   - identifier   dotted or single-segment field name
 *   - string       single-quoted literal (value is unquoted)
 *   - number       integer or decimal literal
 *   - op           = | != | < | > | <= | >=
 *   - lparen       (
 *   - rparen       )
 *   - comma        ,
 *   - eof          end of input
 */

import { QueryError } from './errors.js'

const KEYWORDS = new Set([
    'AND',
    'OR',
    'NOT',
    'IN',
    'LIKE',
    'IS',
    'NULL',
    'TRUE',
    'FALSE',
])

export function tokenize(input) {
    const tokens = []
    const len = input.length
    let i = 0

    while (i < len) {
        const ch = input[i]

        if (isWhitespace(ch)) {
            i++
            continue
        }

        if (ch === '(') {
            tokens.push({ type: 'lparen', value: '(', position: i })
            i++
            continue
        }

        if (ch === ')') {
            tokens.push({ type: 'rparen', value: ')', position: i })
            i++
            continue
        }

        if (ch === ',') {
            tokens.push({ type: 'comma', value: ',', position: i })
            i++
            continue
        }

        if (ch === "'") {
            const start = i
            i++
            let value = ''
            while (i < len && input[i] !== "'") {
                value += input[i]
                i++
            }
            if (i >= len) {
                throw new QueryError('unterminated string literal', {
                    position: start,
                    input,
                })
            }
            i++ // closing quote
            tokens.push({ type: 'string', value, position: start })
            continue
        }

        if (ch === '=') {
            tokens.push({ type: 'op', value: '=', position: i })
            i++
            continue
        }

        if (ch === '!' && input[i + 1] === '=') {
            tokens.push({ type: 'op', value: '!=', position: i })
            i += 2
            continue
        }

        if (ch === '<') {
            if (input[i + 1] === '=') {
                tokens.push({ type: 'op', value: '<=', position: i })
                i += 2
            } else {
                tokens.push({ type: 'op', value: '<', position: i })
                i++
            }
            continue
        }

        if (ch === '>') {
            if (input[i + 1] === '=') {
                tokens.push({ type: 'op', value: '>=', position: i })
                i += 2
            } else {
                tokens.push({ type: 'op', value: '>', position: i })
                i++
            }
            continue
        }

        if (isDigit(ch) || (ch === '-' && isDigit(input[i + 1]))) {
            const start = i
            if (ch === '-') i++
            while (i < len && isDigit(input[i])) i++
            if (input[i] === '.' && isDigit(input[i + 1])) {
                i++
                while (i < len && isDigit(input[i])) i++
            }
            const raw = input.slice(start, i)
            const value = Number(raw)
            if (Number.isNaN(value)) {
                throw new QueryError(`invalid number literal: ${raw}`, {
                    position: start,
                    input,
                })
            }
            tokens.push({ type: 'number', value, position: start })
            continue
        }

        if (isIdentStart(ch)) {
            const start = i
            while (i < len && isIdentContinue(input[i])) i++
            const raw = input.slice(start, i)
            const upper = raw.toUpperCase()
            if (KEYWORDS.has(upper)) {
                tokens.push({ type: 'keyword', value: upper, position: start })
            } else {
                tokens.push({ type: 'identifier', value: raw, position: start })
            }
            continue
        }

        throw new QueryError(`unexpected character '${ch}'`, {
            position: i,
            input,
        })
    }

    tokens.push({ type: 'eof', value: null, position: len })
    return tokens
}

function isWhitespace(ch) {
    return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r'
}

function isDigit(ch) {
    return ch >= '0' && ch <= '9'
}

function isIdentStart(ch) {
    return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_'
}

function isIdentContinue(ch) {
    return isIdentStart(ch) || isDigit(ch) || ch === '.' || ch === '-'
}
