/**
 * Error class for parse failures in @uniweb/query.
 *
 * Carries the position within the input and a short snippet showing
 * where the parser gave up, so callers can point authors at the
 * offending character in a YAML query file.
 */

export class QueryError extends Error {
    constructor(message, { position = -1, input = '' } = {}) {
        const snippet = buildSnippet(input, position)
        super(snippet ? `${message}\n  ${snippet}` : message)
        this.name = 'QueryError'
        this.position = position
        this.input = input
        this.snippet = snippet
    }
}

function buildSnippet(input, position) {
    if (!input || position < 0) return ''
    const start = Math.max(0, position - 20)
    const end = Math.min(input.length, position + 20)
    const prefix = start > 0 ? '…' : ''
    const suffix = end < input.length ? '…' : ''
    const excerpt = input.slice(start, end)
    const caretPad = ' '.repeat(prefix.length + (position - start))
    return `${prefix}${excerpt}${suffix}\n  ${caretPad}^`
}
