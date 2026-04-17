import { describe, it, expect } from 'vitest'
import { tokenize } from '../src/lexer.js'
import { QueryError } from '../src/errors.js'

function types(tokens) {
    return tokens.map((t) => t.type)
}

function values(tokens) {
    return tokens.map((t) => t.value)
}

describe('tokenize: basic tokens', () => {
    it('emits eof at the end', () => {
        expect(types(tokenize(''))).toEqual(['eof'])
    })

    it('tokenizes identifiers and keywords', () => {
        const tokens = tokenize('name AND rank')
        expect(types(tokens)).toEqual(['identifier', 'keyword', 'identifier', 'eof'])
        expect(values(tokens).slice(0, 3)).toEqual(['name', 'AND', 'rank'])
    })

    it('lowercase keywords are upper-cased in tokens', () => {
        const tokens = tokenize('rank = 1 and tenured')
        const keywords = tokens.filter((t) => t.type === 'keyword').map((t) => t.value)
        expect(keywords).toEqual(['AND'])
    })

    it('tokenizes all operators', () => {
        const tokens = tokenize('= != < > <= >=')
        expect(
            tokens.filter((t) => t.type === 'op').map((t) => t.value),
        ).toEqual(['=', '!=', '<', '>', '<=', '>='])
    })

    it('tokenizes parens and commas', () => {
        const tokens = tokenize('(a, b)')
        expect(types(tokens)).toEqual([
            'lparen',
            'identifier',
            'comma',
            'identifier',
            'rparen',
            'eof',
        ])
    })
})

describe('tokenize: literals', () => {
    it('tokenizes single-quoted strings', () => {
        const tokens = tokenize("name = 'Darwin'")
        const str = tokens.find((t) => t.type === 'string')
        expect(str.value).toBe('Darwin')
    })

    it('tokenizes positive integers', () => {
        const tokens = tokenize('year = 1859')
        const num = tokens.find((t) => t.type === 'number')
        expect(num.value).toBe(1859)
    })

    it('tokenizes decimals', () => {
        const tokens = tokenize('score = 3.14')
        const num = tokens.find((t) => t.type === 'number')
        expect(num.value).toBe(3.14)
    })

    it('tokenizes negative numbers', () => {
        const tokens = tokenize('offset = -5')
        const num = tokens.find((t) => t.type === 'number')
        expect(num.value).toBe(-5)
    })

    it('tokenizes TRUE / FALSE / NULL as keywords', () => {
        const tokens = tokenize('a = TRUE AND b = false AND c = NULL')
        const keywords = tokens.filter((t) => t.type === 'keyword').map((t) => t.value)
        expect(keywords).toContain('TRUE')
        expect(keywords).toContain('FALSE')
        expect(keywords).toContain('NULL')
        expect(keywords).toContain('AND')
    })
})

describe('tokenize: identifiers with dots and dashes', () => {
    it('allows dotted paths in identifiers', () => {
        const tokens = tokenize('tenure.start = 2015')
        const ident = tokens.find((t) => t.type === 'identifier')
        expect(ident.value).toBe('tenure.start')
    })

    it('allows deeply nested dotted paths', () => {
        const tokens = tokenize('a.b.c.d = 1')
        const ident = tokens.find((t) => t.type === 'identifier')
        expect(ident.value).toBe('a.b.c.d')
    })

    it('allows dashes in identifiers', () => {
        const tokens = tokenize('first-name = x')
        const ident = tokens.find((t) => t.type === 'identifier')
        expect(ident.value).toBe('first-name')
    })
})

describe('tokenize: errors', () => {
    it('throws on unterminated string literal', () => {
        expect(() => tokenize("name = 'Darwin")).toThrow(QueryError)
        expect(() => tokenize("name = 'Darwin")).toThrow(/unterminated/)
    })

    it('throws on unexpected character', () => {
        expect(() => tokenize('a @ b')).toThrow(/unexpected character/)
    })

    it('includes position info in errors', () => {
        try {
            tokenize("name = '")
        } catch (e) {
            expect(e).toBeInstanceOf(QueryError)
            expect(e.position).toBe(7)
            return
        }
        throw new Error('expected error to be thrown')
    })
})
