/**
 * Pure Arena reasoning helpers.
 *
 * No browser globals and a single data import, so this module can be unit
 * tested under Node. The client renders what the server annotates; it never
 * guesses what a model accepts.
 */
import { ARENA_ROUTER_MODEL } from './constants.js';

/** Efforts the gateway understands, ordered from least to most expensive. */
export const ARENA_EFFORT_ORDER = ['low', 'medium', 'high', 'max'];

/**
 * Thrown when a completion stopped on the length limit without writing text.
 * Carries the token counts that explain the cause.
 */
export class EmptyCompletionError extends Error {
    /**
     * @param {string} message User-facing explanation
     * @param {Record<string, unknown>} [details] Token counts behind the failure
     */
    constructor(message, details = {}) {
        super(message);
        this.name = 'EmptyCompletionError';
        this.details = details;
    }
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
 * A descriptor wins over the id, because the descriptor comes from the server.
 * @param {string} model Selected model id
 * @param {{ type?: string }|null} [descriptor] Server-annotated capability
 * @returns {boolean}
 */
export function isArenaRouter(model, descriptor = null) {
    if (descriptor && descriptor.type === 'router') return true;
    return typeof model === 'string' && model === ARENA_ROUTER_MODEL;
}

/**
 * Maps a UI effort value to the value to send, or undefined to send nothing.
 * @param {string} uiValue Value of the Reasoning Effort select
 * @param {{ type?: string, efforts?: string[], canDisable?: boolean }|null} descriptor
 * @param {string} [model] Selected model id
 * @returns {string|undefined}
 */
export function resolveArenaEffort(uiValue, descriptor, model = '') {
    if (isArenaRouter(model, descriptor)) return undefined;
    if (!descriptor || descriptor.type !== 'model' || !Array.isArray(descriptor.efforts)) return undefined;
    if (typeof uiValue !== 'string') return undefined;

    const value = uiValue.trim().toLowerCase();
    if (value.length === 0 || value === 'auto') return undefined;
    if (value === 'min' || value === 'minimal') return lowestEffort(descriptor.efforts);
    if (value === 'none') {
        return descriptor.canDisable === true && descriptor.efforts.includes('none') ? 'none' : undefined;
    }

    return descriptor.efforts.includes(value) ? value : undefined;
}

/**
 * True only when a reply was cut off by the length limit and produced no text
 * and no tool calls. Anything else (normal stop, tool-only reply) is valid.
 * @param {{ finishReason?: string|null, text?: string|null, toolCalls?: unknown[]|null }} reply
 * @returns {boolean}
 */
export function isLengthTruncatedWithoutText({ finishReason, text, toolCalls }) {
    if (finishReason !== 'length') return false;
    if (typeof text === 'string' && text.trim().length > 0) return false;
    if (Array.isArray(toolCalls) && toolCalls.length > 0) return false;
    return true;
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function formatNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '0';
    return Math.trunc(number).toLocaleString('en-US');
}

/**
 * Builds the failed-generation message, naming the actual token counts.
 * @param {{ completionTokens?: unknown, reasoningTokens?: unknown, maxTokens?: unknown, maxContext?: unknown }} details
 * @returns {string}
 */
export function buildEmptyReplyMessage({ completionTokens, reasoningTokens, maxTokens, maxContext }) {
    const completion = Number(completionTokens);
    const reasoning = Number(reasoningTokens);
    const hasReasoning = Number.isFinite(reasoning) && reasoning > 0;

    if (hasReasoning) {
        const spent = Number.isFinite(completion) && completion > 0 ? completion : reasoning;
        let suggestion = Math.max(spent * 2, reasoning + 1024);
        const cap = Number(maxContext);
        if (Number.isFinite(cap) && cap > 0) {
            suggestion = Math.min(suggestion, cap);
        }

        return `Reasoning used all ${formatNumber(spent)} completion tokens before any text was written. `
            + `Raise Response Length to at least ${formatNumber(suggestion)}, or lower Reasoning Effort.`;
    }

    return 'The model reached the Response Length limit before writing text. Raise Response Length (tokens).';
}
