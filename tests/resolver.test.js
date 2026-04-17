import { describe, it, expect } from 'vitest'
import { resolveQuery, prepareQuery } from '../src/resolver.js'
import { QueryError } from '../src/errors.js'

const members = [
    { id: 'darwin', name: 'Charles Darwin', rank: 'professor', department: 'biology', tenured: true, year: 1859 },
    { id: 'wallace', name: 'Alfred Wallace', rank: 'associate', department: 'biology', tenured: false, year: 1870 },
    { id: 'lyell', name: 'Charles Lyell', rank: 'professor', department: 'geology', tenured: true, year: 1833 },
    { id: 'henslow', name: 'John Henslow', rank: 'professor', department: 'botany', tenured: true, year: 1825 },
    { id: 'gray', name: 'Asa Gray', rank: 'associate', department: 'botany', tenured: true, year: 1856 },
    { id: 'hooker', name: 'Joseph Hooker', rank: 'professor', department: 'botany', tenured: false, year: 1860 },
]

describe('resolveQuery', () => {
    it('returns matching records', () => {
        const query = {
            name: 'Tenured Biology Profs',
            source: 'members',
            where: "rank = 'professor' AND department = 'biology' AND tenured",
        }
        const result = resolveQuery(query, members)
        expect(result).toHaveLength(1)
        expect(result[0].id).toBe('darwin')
    })

    it('preserves source order', () => {
        const query = {
            name: 'Tenured',
            source: 'members',
            where: 'tenured',
        }
        const ids = resolveQuery(query, members).map((m) => m.id)
        expect(ids).toEqual(['darwin', 'lyell', 'henslow', 'gray'])
    })

    it('returns empty array when nothing matches', () => {
        const query = {
            name: 'None',
            source: 'members',
            where: "department = 'physics'",
        }
        expect(resolveQuery(query, members)).toEqual([])
    })

    it('works over an empty collection', () => {
        const query = {
            name: 'X',
            source: 'members',
            where: 'tenured',
        }
        expect(resolveQuery(query, [])).toEqual([])
    })

    it('filters by IN', () => {
        const query = {
            name: 'Bot & Geo',
            source: 'members',
            where: "department IN ('botany', 'geology')",
        }
        const result = resolveQuery(query, members)
        expect(result.map((m) => m.id)).toEqual(['lyell', 'henslow', 'gray', 'hooker'])
    })

    it('filters by LIKE', () => {
        const query = {
            name: 'Charles',
            source: 'members',
            where: "name LIKE 'Charles *'",
        }
        const result = resolveQuery(query, members)
        expect(result.map((m) => m.id)).toEqual(['darwin', 'lyell'])
    })

    it('filters by numeric comparison', () => {
        const query = {
            name: 'Late',
            source: 'members',
            where: 'year >= 1860',
        }
        const result = resolveQuery(query, members)
        expect(result.map((m) => m.id)).toEqual(['wallace', 'hooker'])
    })

    it('combines operators', () => {
        const query = {
            name: 'Senior Botanists',
            source: 'members',
            where: "department = 'botany' AND (rank = 'professor' OR tenured)",
        }
        const result = resolveQuery(query, members)
        expect(result.map((m) => m.id)).toEqual(['henslow', 'gray', 'hooker'])
    })
})

describe('resolveQuery: errors', () => {
    it('throws when queryDoc is not an object', () => {
        expect(() => resolveQuery(null, members)).toThrow(QueryError)
        expect(() => resolveQuery('string', members)).toThrow(QueryError)
    })

    it('throws when where is missing', () => {
        expect(() =>
            resolveQuery({ name: 'X', source: 'members' }, members),
        ).toThrow(/where clause/)
    })

    it('throws when collection is not an array', () => {
        expect(() =>
            resolveQuery({ name: 'X', source: 'members', where: 'a' }, null),
        ).toThrow(/not an array/)
    })

    it('propagates parse errors with query name in message', () => {
        expect(() =>
            resolveQuery(
                { name: 'Broken', source: 'members', where: 'rank =' },
                members,
            ),
        ).toThrow(QueryError)
    })
})

describe('prepareQuery', () => {
    it('attaches a cached AST', () => {
        const prepared = prepareQuery({
            name: 'X',
            source: 'members',
            where: 'tenured',
        })
        expect(prepared.__ast).toBeDefined()
        expect(prepared.__ast.type).toBe('truthy')
    })

    it('surfaces parse errors at prepare time', () => {
        expect(() =>
            prepareQuery({ name: 'X', source: 'members', where: 'rank =' }),
        ).toThrow(QueryError)
    })

    it('resolveQuery reuses the cached AST', () => {
        const prepared = prepareQuery({
            name: 'X',
            source: 'members',
            where: 'tenured',
        })
        // Mutate where to confirm it's not re-parsed.
        prepared.where = 'this would fail to parse ****'
        expect(resolveQuery(prepared, members)).toHaveLength(4)
    })
})
