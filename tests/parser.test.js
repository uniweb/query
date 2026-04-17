import { describe, it, expect } from 'vitest'
import { parseQuery } from '../src/parser.js'
import { QueryError } from '../src/errors.js'

describe('parseQuery: comparisons', () => {
    it('parses equality', () => {
        expect(parseQuery("rank = 'professor'")).toEqual({
            type: 'compare',
            op: '=',
            field: 'rank',
            value: 'professor',
        })
    })

    it('parses all six comparison operators', () => {
        for (const op of ['=', '!=', '<', '>', '<=', '>=']) {
            const ast = parseQuery(`n ${op} 5`)
            expect(ast).toMatchObject({ type: 'compare', op, field: 'n', value: 5 })
        }
    })

    it('parses boolean literals as values', () => {
        expect(parseQuery('tenured = TRUE').value).toBe(true)
        expect(parseQuery('tenured = false').value).toBe(false)
    })

    it('parses NULL as value', () => {
        expect(parseQuery('field = NULL').value).toBe(null)
    })

    it('parses dotted field paths', () => {
        expect(parseQuery('tenure.start = 2015').field).toBe('tenure.start')
    })
})

describe('parseQuery: IN, LIKE, IS NULL', () => {
    it('parses IN with multiple values', () => {
        expect(parseQuery("dept IN ('bio', 'chem', 'physics')")).toEqual({
            type: 'in',
            field: 'dept',
            values: ['bio', 'chem', 'physics'],
        })
    })

    it('parses IN with mixed types', () => {
        const ast = parseQuery("status IN ('active', 2, TRUE, NULL)")
        expect(ast.values).toEqual(['active', 2, true, null])
    })

    it('parses LIKE', () => {
        const ast = parseQuery("name LIKE 'D*'")
        expect(ast.type).toBe('like')
        expect(ast.field).toBe('name')
        expect(ast.pattern.test('Darwin')).toBe(true)
        expect(ast.pattern.test('Bob')).toBe(false)
    })

    it('LIKE ? matches exactly one character', () => {
        const ast = parseQuery("code LIKE 'A?C'")
        expect(ast.pattern.test('ABC')).toBe(true)
        expect(ast.pattern.test('AC')).toBe(false)
        expect(ast.pattern.test('ABBC')).toBe(false)
    })

    it('parses IS NULL and IS NOT NULL', () => {
        expect(parseQuery('field IS NULL')).toMatchObject({
            type: 'null',
            field: 'field',
            negate: false,
        })
        expect(parseQuery('field IS NOT NULL')).toMatchObject({
            type: 'null',
            field: 'field',
            negate: true,
        })
    })
})

describe('parseQuery: boolean composition', () => {
    it('parses AND', () => {
        const ast = parseQuery("rank = 'professor' AND tenured")
        expect(ast.type).toBe('and')
        expect(ast.children).toHaveLength(2)
    })

    it('flattens chained AND', () => {
        const ast = parseQuery('a AND b AND c')
        expect(ast.type).toBe('and')
        expect(ast.children).toHaveLength(3)
    })

    it('flattens chained OR', () => {
        const ast = parseQuery('a OR b OR c')
        expect(ast.type).toBe('or')
        expect(ast.children).toHaveLength(3)
    })

    it('gives AND higher precedence than OR', () => {
        const ast = parseQuery('a OR b AND c')
        expect(ast.type).toBe('or')
        expect(ast.children[0]).toMatchObject({ type: 'truthy', field: 'a' })
        expect(ast.children[1].type).toBe('and')
    })

    it('parses NOT', () => {
        const ast = parseQuery('NOT tenured')
        expect(ast.type).toBe('not')
        expect(ast.child).toMatchObject({ type: 'truthy', field: 'tenured' })
    })

    it('NOT binds tighter than AND', () => {
        const ast = parseQuery('NOT a AND b')
        expect(ast.type).toBe('and')
        expect(ast.children[0].type).toBe('not')
    })

    it('handles parenthesized expressions', () => {
        const ast = parseQuery('a AND (b OR c)')
        expect(ast.type).toBe('and')
        expect(ast.children[1].type).toBe('or')
    })

    it('supports bare field for truthy check', () => {
        expect(parseQuery('tenured')).toEqual({ type: 'truthy', field: 'tenured' })
    })
})

describe('parseQuery: case-insensitive keywords', () => {
    it('accepts lowercase and, or, not, in, like, is, null', () => {
        const ast = parseQuery("rank = 'p' and tenured or emeritus")
        expect(ast.type).toBe('or')
    })

    it('accepts mixed case', () => {
        const ast = parseQuery('a And B oR nOt c')
        expect(ast).toBeDefined()
    })
})

describe('parseQuery: error cases', () => {
    it('throws on empty input', () => {
        expect(() => parseQuery('')).toThrow(QueryError)
        expect(() => parseQuery('   ')).toThrow(/empty/)
    })

    it('throws on non-string input', () => {
        expect(() => parseQuery(null)).toThrow(/must be a string/)
        expect(() => parseQuery(42)).toThrow(/must be a string/)
    })

    it('throws on unmatched parenthesis', () => {
        expect(() => parseQuery('(a AND b')).toThrow(QueryError)
    })

    it('throws on trailing tokens', () => {
        expect(() => parseQuery('a = 1 extra')).toThrow(/end of input/)
    })

    it('throws on value where field expected', () => {
        expect(() => parseQuery("'x' = 1")).toThrow(/field name/)
    })

    it('throws on LIKE without a string pattern', () => {
        expect(() => parseQuery('name LIKE 5')).toThrow(/string pattern/)
    })

    it('throws on IS not followed by NULL', () => {
        expect(() => parseQuery('field IS tenured')).toThrow(/NULL/)
    })
})
