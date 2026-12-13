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
 * Reads message content as a list of parts.
 * @param {unknown} content Message content
 * @returns {unknown[]} Content parts
 */
function toContentParts(content) {
    if (Array.isArray(content)) return content;
    if (typeof content === 'string' && content.length > 0) return [{ type: 'text', text: content }];
    return [];
}

/**
 * Finds the last text part in a part list.
 * @param {unknown[]} parts Content parts
 * @returns {number} Index of the last text part, or -1 when there is none
 */
function findLastTextPartIndex(parts) {
    for (let index = parts.length - 1; index >= 0; index--) {
        const part = asRecord(parts[index]);
        if (!part) continue;
        if (part.type !== undefined && part.type !== 'text') continue;
        if (typeof part.text === 'string') return index;
    }
    return -1;
}

/**
 * Appends content to a message without dropping inline media.
 * @param {Record<string, unknown>} target Message receiving the content
 * @param {unknown} content Content to append
 * @returns {void}
 */
function appendContent(target, content) {
    const incoming = toContentParts(content);
    if (incoming.length === 0) return;

    const texts = [];
    const media = [];
    for (const part of incoming) {
        const record = typeof part === 'string' ? { type: 'text', text: part } : asRecord(part);
        if (!record) {
            media.push(part);
            continue;
        }
        const isText = record.type === undefined || record.type === 'text';
        if (isText && typeof record.text === 'string') {
            texts.push(record.text);
        } else {
            media.push(part);
        }
    }

    // A plain string turn stays a string when nothing but text is appended.
    if (typeof target.content === 'string' && media.length === 0) {
        target.content = [target.content, ...texts].filter(text => text.length > 0).join('\n\n');
        return;
    }

    const current = toContentParts(target.content);
    for (const text of texts) {
        const lastIndex = findLastTextPartIndex(current);
        const lastPart = lastIndex === -1 ? null : asRecord(current[lastIndex]);
        if (lastPart && typeof lastPart.text === 'string') {
            lastPart.text = lastPart.text.length > 0 ? `${lastPart.text}\n\n${text}` : text;
            continue;
        }
        current.push({ type: 'text', text });
    }

    current.push(...media);

    target.content = current;
}

/**
 * Merges trailing assistant turns into the preceding user turn.
 *
 * The newest Gemini models reject a request that ends with a model turn
 * (prefill). Merging rather than retagging keeps user and model turns
 * alternating, and mirrors what convertGooglePrompt() does for the direct
 * Google sources. A trailing turn carrying tool calls is left untouched so a
 * tool sequence keeps its roles.
 *
 * @param {unknown[]} messages Messages in OpenAI chat format, mutated in place
 * @returns {boolean} Whether the messages were changed
 */
export function mergeTrailingAssistantTurn(messages) {
    if (!Array.isArray(messages) || messages.length === 0) return false;

    let firstTrailing = messages.length;
    while (firstTrailing > 0) {
        const message = asRecord(messages[firstTrailing - 1]);
        if (!message || message.role !== 'assistant') break;
        firstTrailing--;
    }

    if (firstTrailing === messages.length) return false;

    const trailing = messages.slice(firstTrailing);
    for (const message of trailing) {
        const record = asRecord(message);
        if (!record) return false;
        if (Array.isArray(record.tool_calls) || typeof record.tool_call_id === 'string') return false;
    }

    const previous = firstTrailing > 0 ? asRecord(messages[firstTrailing - 1]) : null;

    if (previous && previous.role === 'user') {
        for (const message of trailing) {
            const record = asRecord(message);
            if (record) appendContent(previous, record.content);
        }
        messages.splice(firstTrailing, trailing.length);
        return true;
    }

    const head = asRecord(messages[firstTrailing]);
    if (!head) return false;

    head.role = 'user';
    for (const message of trailing.slice(1)) {
        const record = asRecord(message);
        if (record) appendContent(head, record.content);
    }
    messages.splice(firstTrailing + 1, trailing.length - 1);
    return true;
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
