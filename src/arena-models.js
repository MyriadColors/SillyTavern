// @ts-check
/**
 * Arena model capability registry.
 *
 * Arena's `/v1/models` response exposes only `arena_endpoint`, `arena_type`,
 * `created`, `id`, `object` and `owned_by`, so there is no reliable per-model
 * capability feed. Everything here is therefore fail-closed: a model that is not
 * verified to accept a reasoning effort is offered none and sent none.
 *
 * Adding coverage means adding a verified entry backed by a probe, not guessing.
 */

/** @type {string} */
export const ARENA_ROUTER_ID = 'coding-router-preview';

/** Efforts the gateway understands, ordered from least to most expensive. */
export const ARENA_EFFORT_ORDER = ['low', 'medium', 'high', 'max'];

/**
 * @typedef {object} ArenaReasoningEntry
 * @property {string[]} efforts Efforts this model accepts
 * @property {boolean} canDisable Whether reasoning can be turned off entirely
 * @property {string} family Model family label, for display and diagnostics
 */

/**
 * @typedef {object} ArenaReasoningDescriptor
 * @property {string} id Model id
 * @property {'model'|'router'} type
 * @property {string[]} efforts Allowed effort values, least to most expensive
 * @property {boolean} canDisable Whether `none` is accepted
 * @property {string} family
 * @property {'metadata'|'registry'|'router'} source Where the descriptor came from
 */

/**
 * Verified direct models.
 * `glm-5p3` rejects `reasoning_effort: "none"` with an explicit 400, so
 * `canDisable` is false; low/medium/high/max were each accepted in probing.
 * @type {Record<string, ArenaReasoningEntry>}
 */
const MODEL_REASONING = {
    'glm-5p3': { efforts: ['low', 'medium', 'high', 'max'], canDisable: false, family: 'glm' },
};

/**
 * Narrows an unknown value to a plain object.
 * @param {unknown} value
 * @returns {Record<string, unknown>|null}
 */
function asRecord(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return /** @type {Record<string, unknown>} */ (value);
}

/**
 * Keeps only effort values the gateway is known to accept.
 * @param {unknown} value
 * @returns {string[]|null}
 */
function normalizeEfforts(value) {
    if (!Array.isArray(value)) return null;

    /** @type {string[]} */
    const efforts = [];
    for (const item of value) {
        if (typeof item !== 'string') continue;
        const effort = item.trim().toLowerCase();
        if (ARENA_EFFORT_ORDER.includes(effort) && !efforts.includes(effort)) {
            efforts.push(effort);
        }
    }

    return efforts.length > 0 ? efforts : null;
}

/**
 * Reads advertised efforts from any metadata shape Arena might grow into.
 * @param {Record<string, unknown>} metadata
 * @returns {string[]|null}
 */
function metadataEfforts(metadata) {
    const direct = normalizeEfforts(metadata.reasoning_efforts);
    if (direct) return direct;

    const annotated = asRecord(metadata.arena_reasoning);
    if (annotated) {
        const fromAnnotated = normalizeEfforts(annotated.efforts);
        if (fromAnnotated) return fromAnnotated;
    }

    const reasoning = asRecord(metadata.reasoning);
    if (reasoning) {
        const fromReasoning = normalizeEfforts(reasoning.efforts);
        if (fromReasoning) return fromReasoning;
    }

    const capabilities = asRecord(metadata.capabilities);
    if (capabilities) {
        const fromCapabilities = normalizeEfforts(capabilities.reasoning_efforts);
        if (fromCapabilities) return fromCapabilities;

        const nested = asRecord(capabilities.reasoning);
        if (nested) {
            const fromNested = normalizeEfforts(nested.efforts);
            if (fromNested) return fromNested;
        }
    }

    return null;
}

/**
 * @param {string} id
 * @returns {string}
 */
function familyOf(id) {
    const lower = id.toLowerCase();
    const dash = lower.indexOf('-');
    return dash === -1 ? lower : lower.slice(0, dash);
}

/**
 * Router detection prefers metadata and falls back to the published id.
 * @param {unknown} model A model entry, or any model-shaped object
 * @returns {boolean}
 */
export function isArenaRouterModel(model) {
    const record = asRecord(model);
    if (!record) return false;

    const arenaType = record.arena_type;
    if (typeof arenaType === 'string' && arenaType.toLowerCase().includes('router')) {
        return true;
    }

    return record.id === ARENA_ROUTER_ID;
}

/**
 * Resolves the reasoning descriptor for a model.
 * @param {string|Record<string, unknown>|null|undefined} model Model id or entry
 * @param {Record<string, unknown>|null} [metadata] Model entry to read metadata from
 * @returns {ArenaReasoningDescriptor|null}
 */
export function getArenaReasoning(model, metadata = null) {
    /** @type {string} */
    let id = '';
    /** @type {Record<string, unknown>|null} */
    let meta = metadata;

    if (typeof model === 'string') {
        id = model;
    } else {
        const record = asRecord(model);
        if (!record) return null;
        id = typeof record.id === 'string' ? record.id : '';
        meta = metadata ?? record;
    }

    if (id === ARENA_ROUTER_ID || (meta && isArenaRouterModel(meta))) {
        return { id, type: 'router', efforts: [], canDisable: false, family: 'router', source: 'router' };
    }

    const fromMetadata = meta ? metadataEfforts(meta) : null;
    if (fromMetadata) {
        return {
            id,
            type: 'model',
            efforts: fromMetadata,
            canDisable: false,
            family: familyOf(id),
            source: 'metadata',
        };
    }

    const registered = MODEL_REASONING[id];
    if (registered) {
        return {
            id,
            type: 'model',
            efforts: [...registered.efforts],
            canDisable: registered.canDisable,
            family: registered.family,
            source: 'registry',
        };
    }

    return null;
}

/**
 * @param {readonly string[]} efforts
 * @returns {string|undefined}
 */
export function lowestEffort(efforts) {
    /** @type {string|null} */
    let lowest = null;

    for (const effort of efforts) {
        if (!ARENA_EFFORT_ORDER.includes(effort)) continue;
        if (lowest === null || ARENA_EFFORT_ORDER.indexOf(effort) < ARENA_EFFORT_ORDER.indexOf(lowest)) {
            lowest = effort;
        }
    }

    return lowest ?? undefined;
}

/**
 * Returns the effort value to send upstream, or undefined to send nothing.
 * This is the server-side gate: a stale or hostile client cannot get an
 * unsupported value through.
 * @param {string|Record<string, unknown>|null|undefined} model Model id or entry
 * @param {unknown} effort Requested effort as received from the client
 * @param {Record<string, unknown>|null} [metadata] Model entry to read metadata from
 * @returns {string|undefined}
 */
export function resolveArenaEffort(model, effort, metadata = null) {
    if (typeof effort !== 'string') return undefined;

    const value = effort.trim().toLowerCase();
    if (value.length === 0) return undefined;

    const descriptor = getArenaReasoning(model, metadata);
    if (!descriptor || descriptor.type !== 'model') return undefined;

    if (value === 'auto') return undefined;
    if (value === 'none') {
        return descriptor.canDisable && descriptor.efforts.includes('none') ? 'none' : undefined;
    }
    if (value === 'min' || value === 'minimal') return lowestEffort(descriptor.efforts);

    return descriptor.efforts.includes(value) ? value : undefined;
}

/**
 * Annotates a `/v1/models` payload in place with `arena_reasoning` per entry.
 * Tolerates an array, an object with a `data` array, and entries without an id.
 * @param {unknown} data
 * @returns {unknown}
 */
export function annotateArenaModels(data) {
    const list = Array.isArray(data) ? data : asRecord(data)?.data;
    if (!Array.isArray(list)) return data;

    for (const entry of list) {
        const model = asRecord(entry);
        if (!model || typeof model.id !== 'string') continue;
        model.arena_reasoning = getArenaReasoning(model);
    }

    return data;
}
