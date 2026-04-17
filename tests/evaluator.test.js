import { describe, it, expect } from 'vitest'
import { parseQuery } from '../src/parser.js'
import { evaluate, getField } from '../src/evaluator.js'

const run = (where, record) => evaluate(parseQuery(where), record)

describe('evaluate: equality and comparison', () => {
    it('equality on strings', () => {
        expect(run("rank = 'professor'", { rank: 'professor' })).toBe(true)
        expect(run("rank = 'professor'", { rank: 'student' })).toBe(false)
    })

    it('equality is case-sensitive', () => {
        expect(run("name = 'Darwin'", { name: 'darwin' })).toBe(false)
    })

    it('inequality', () => {
        expect(run("dept != 'bio'", { dept: 'chem' })).toBe(true)
        expect(run("dept != 'bio'", { dept: 'bio' })).toBe(false)
    })

    it('numeric comparison', () => {
        expect(run('year > 1850', { year: 1859 })).toBe(true)
        expect(run('year > 1850', { year: 1800 })).toBe(false)
        expect(run('year >= 1850', { year: 1850 })).toBe(true)
        expect(run('year < 1850', { year: 1849 })).toBe(true)
        expect(run('year <= 1850', { year: 1850 })).toBe(true)
    })

    it('string lex comparison', () => {
        expect(run("name < 'Z'", { name: 'Alice' })).toBe(true)
        expect(run("name > 'Z'", { name: 'Alice' })).toBe(false)
    })

    it('missing field → false for comparisons', () => {
        expect(run("rank = 'professor'", {})).toBe(false)
        expect(run('year > 1850', {})).toBe(false)
    })

    it('type mismatch → false (no coercion, no throw)', () => {
        expect(run('year > 1850', { year: 'notanumber' })).toBe(false)
        expect(run("name < 'Z'", { name: 42 })).toBe(false)
    })
})

describe('evaluate: ISO-date string ordering', () => {
    it('compares ISO date strings as dates', () => {
        expect(run("start > '2020-01-01'", { start: '2020-06-15' })).toBe(true)
        expect(run("start > '2020-01-01'", { start: '2019-12-31' })).toBe(false)
    })

    it('handles date strings with time component', () => {
        expect(
            run("start > '2020-01-01'", { start: '2020-06-15T10:00:00Z' }),
        ).toBe(true)
    })

    it('compares Date instances', () => {
        expect(
            run("start > '2020-01-01'", { start: new Date('2021-01-01') }),
        ).toBe(true)
    })

    it('non-ISO-date strings still compare lexicographically', () => {
        expect(run("tag > 'alpha'", { tag: 'beta' })).toBe(true)
    })
})

describe('evaluate: IN', () => {
    it('matches any listed value', () => {
        expect(run("dept IN ('bio', 'chem')", { dept: 'chem' })).toBe(true)
        expect(run("dept IN ('bio', 'chem')", { dept: 'physics' })).toBe(false)
    })

    it('uses strict equality', () => {
        expect(run('n IN (1, 2, 3)', { n: 2 })).toBe(true)
        expect(run('n IN (1, 2, 3)', { n: '2' })).toBe(false)
    })

    it('empty left side returns false', () => {
        expect(run("dept IN ('bio')", {})).toBe(false)
    })
})

describe('evaluate: LIKE (shell glob)', () => {
    it('matches * for any run', () => {
        expect(run("name LIKE 'D*'", { name: 'Darwin' })).toBe(true)
        expect(run("name LIKE '*win'", { name: 'Darwin' })).toBe(true)
        expect(run("name LIKE 'D*n'", { name: 'Darwin' })).toBe(true)
        expect(run("name LIKE 'D*'", { name: 'Alice' })).toBe(false)
    })

    it('matches ? for one character', () => {
        expect(run("code LIKE 'A?C'", { code: 'ABC' })).toBe(true)
        expect(run("code LIKE 'A?C'", { code: 'AC' })).toBe(false)
    })

    it('does not reinterpret regex metacharacters', () => {
        expect(run("name LIKE 'a.b'", { name: 'a.b' })).toBe(true)
        expect(run("name LIKE 'a.b'", { name: 'axb' })).toBe(false)
    })

    it('non-string field returns false', () => {
        expect(run("year LIKE '18*'", { year: 1859 })).toBe(false)
    })
})

describe('evaluate: NULL', () => {
    it('IS NULL matches null and undefined', () => {
        expect(run('field IS NULL', { field: null })).toBe(true)
        expect(run('field IS NULL', {})).toBe(true)
        expect(run('field IS NULL', { field: 'x' })).toBe(false)
    })

    it('IS NOT NULL negates', () => {
        expect(run('field IS NOT NULL', { field: 'x' })).toBe(true)
        expect(run('field IS NOT NULL', { field: null })).toBe(false)
        expect(run('field IS NOT NULL', {})).toBe(false)
    })

    it('= NULL requires strict null', () => {
        expect(run('field = NULL', { field: null })).toBe(true)
        expect(run('field = NULL', {})).toBe(false)
    })
})

describe('evaluate: truthy (bare field)', () => {
    it('truthy fields match', () => {
        expect(run('tenured', { tenured: true })).toBe(true)
        expect(run('tenured', { tenured: 1 })).toBe(true)
        expect(run('tenured', { tenured: 'yes' })).toBe(true)
    })

    it('falsy fields do not match', () => {
        expect(run('tenured', { tenured: false })).toBe(false)
        expect(run('tenured', { tenured: 0 })).toBe(false)
        expect(run('tenured', { tenured: '' })).toBe(false)
        expect(run('tenured', { tenured: null })).toBe(false)
        expect(run('tenured', {})).toBe(false)
    })
})

describe('evaluate: boolean composition', () => {
    it('AND short-circuits', () => {
        expect(
            run(
                "rank = 'professor' AND dept = 'biology' AND tenured",
                { rank: 'professor', dept: 'biology', tenured: true },
            ),
        ).toBe(true)
        expect(
            run(
                "rank = 'professor' AND dept = 'biology' AND tenured",
                { rank: 'professor', dept: 'biology', tenured: false },
            ),
        ).toBe(false)
    })

    it('OR short-circuits', () => {
        expect(
            run(
                "dept = 'bio' OR dept = 'chem'",
                { dept: 'chem' },
            ),
        ).toBe(true)
    })

    it('NOT negates', () => {
        expect(run('NOT tenured', { tenured: false })).toBe(true)
        expect(run('NOT tenured', { tenured: true })).toBe(false)
    })

    it('mixed precedence', () => {
        const rec = { rank: 'professor', dept: 'biology', tenured: true, emeritus: false }
        expect(
            run(
                "rank = 'professor' AND (dept = 'biology' OR dept = 'chemistry') AND NOT emeritus",
                rec,
            ),
        ).toBe(true)
    })
})

describe('evaluate: dotted paths', () => {
    it('descends into nested objects', () => {
        const rec = { tenure: { start: 2015, active: true } }
        expect(run('tenure.start = 2015', rec)).toBe(true)
        expect(run('tenure.active', rec)).toBe(true)
    })

    it('missing intermediate → missing', () => {
        expect(run('tenure.start = 2015', {})).toBe(false)
        expect(run('tenure.start IS NULL', {})).toBe(true)
    })

    it('deeply nested paths', () => {
        const rec = { a: { b: { c: 'deep' } } }
        expect(run("a.b.c = 'deep'", rec)).toBe(true)
    })
})

describe('getField', () => {
    it('returns undefined for null/undefined record', () => {
        expect(getField(null, 'a')).toBeUndefined()
        expect(getField(undefined, 'a')).toBeUndefined()
    })

    it('returns top-level values', () => {
        expect(getField({ a: 1 }, 'a')).toBe(1)
    })

    it('returns undefined for missing top-level field', () => {
        expect(getField({}, 'a')).toBeUndefined()
    })

    it('descends into dotted paths', () => {
        expect(getField({ a: { b: 2 } }, 'a.b')).toBe(2)
    })

    it('returns undefined when a segment is null', () => {
        expect(getField({ a: null }, 'a.b')).toBeUndefined()
    })
})
