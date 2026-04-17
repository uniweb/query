/**
 * AST evaluator for the @uniweb/query DSL.
 *
 * Given a parsed query AST and a record (plain object), returns a
 * boolean indicating whether the record matches the predicate.
 *
 * Design notes:
 *
 *   - Missing field in a comparison → false. No silent coercion.
 *   - Missing field in `IS NULL` → true (undefined and null are the
 *     same thing for query purposes).
 *   - String comparison is case-sensitive. Author writes the right
 *     case in the query or uses `LIKE` for looser matching.
 *   - ISO-date strings (YYYY-MM-DD, optionally with a time component)
 *     are compared as dates for <, >, <=, >=. Equality stays as string
 *     equality to keep "equal means exactly equal."
 *   - Dotted paths descend into nested objects. A missing intermediate
 *     treats the whole path as undefined.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T.*)?$/

export function evaluate(ast, record) {
    if (!ast || typeof ast !== 'object') return false
    switch (ast.type) {
        case 'or':
            for (const child of ast.children) {
                if (evaluate(child, record)) return true
            }
            return false

        case 'and':
            for (const child of ast.children) {
                if (!evaluate(child, record)) return false
            }
            return true

        case 'not':
            return !evaluate(ast.child, record)

        case 'compare':
            return evalCompare(ast, record)

        case 'in':
            return evalIn(ast, record)

        case 'like':
            return evalLike(ast, record)

        case 'null':
            return evalNull(ast, record)

        case 'truthy':
            return Boolean(getField(record, ast.field))

        default:
            return false
    }
}

// ---------------------------------------------------------------------------
// Field access
// ---------------------------------------------------------------------------

/**
 * Resolve a dotted path against a record. Returns `undefined` for any
 * missing segment.
 */
export function getField(record, path) {
    if (record == null) return undefined
    if (!path.includes('.')) return record[path]
    const segments = path.split('.')
    let current = record
    for (const seg of segments) {
        if (current == null || typeof current !== 'object') return undefined
        current = current[seg]
    }
    return current
}

// ---------------------------------------------------------------------------
// Operators
// ---------------------------------------------------------------------------

function evalCompare(node, record) {
    const left = getField(record, node.field)
    const right = node.value

    if (left === undefined) return false

    switch (node.op) {
        case '=':
            return left === right
        case '!=':
            return left !== right
        case '<':
            return compareLT(left, right)
        case '>':
            return compareLT(right, left)
        case '<=':
            return compareLT(left, right) || left === right
        case '>=':
            return compareLT(right, left) || left === right
        default:
            return false
    }
}

function evalIn(node, record) {
    const left = getField(record, node.field)
    if (left === undefined) return false
    for (const v of node.values) {
        if (v === left) return true
    }
    return false
}

function evalLike(node, record) {
    const left = getField(record, node.field)
    if (typeof left !== 'string') return false
    return node.pattern.test(left)
}

function evalNull(node, record) {
    const left = getField(record, node.field)
    const isNull = left === null || left === undefined
    return node.negate ? !isNull : isNull
}

// ---------------------------------------------------------------------------
// Ordered comparison
// ---------------------------------------------------------------------------

/**
 * Strict "a < b" comparison with the type-aware rules from the design
 * doc. Returns false on any type mismatch rather than throwing.
 */
function compareLT(a, b) {
    if (a === null || a === undefined || b === null || b === undefined) return false

    if (typeof a === 'number' && typeof b === 'number') return a < b

    if (typeof a === 'string' && typeof b === 'string') {
        if (ISO_DATE.test(a) && ISO_DATE.test(b)) {
            const da = Date.parse(a)
            const db = Date.parse(b)
            if (!Number.isNaN(da) && !Number.isNaN(db)) return da < db
        }
        return a < b
    }

    if (a instanceof Date && b instanceof Date) return a.getTime() < b.getTime()

    if (a instanceof Date && typeof b === 'string' && ISO_DATE.test(b)) {
        return a.getTime() < Date.parse(b)
    }
    if (b instanceof Date && typeof a === 'string' && ISO_DATE.test(a)) {
        return Date.parse(a) < b.getTime()
    }

    if (typeof a === 'boolean' && typeof b === 'boolean') return a < b

    return false
}
