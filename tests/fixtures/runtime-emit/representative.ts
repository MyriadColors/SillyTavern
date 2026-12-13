import { isArenaRouterModel } from '../../../src/arena-models.js';
import { collapseNewlines } from '../../../public/scripts/core/collapse-newlines.js';

export function getRuntimeEmitResult() {
    return {
        backend: isArenaRouterModel({ id: 'coding-router-preview' }),
        frontend: collapseNewlines('one\n\n\ntwo'),
    };
}

if (import.meta.main) {
    const result = getRuntimeEmitResult();
    const expected = { backend: true, frontend: 'one\ntwo' };
    if (JSON.stringify(result) !== JSON.stringify(expected)) {
        throw new Error(`Unexpected Bun source result: ${JSON.stringify(result)}`);
    }
    console.log(JSON.stringify(result));
}
