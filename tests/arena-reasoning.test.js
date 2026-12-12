import { describe, expect, test } from '@jest/globals';
import {
    buildEmptyReplyMessage,
    EmptyCompletionError,
    isArenaRouter,
    isLengthTruncatedWithoutText,
    lowestEffort,
    resolveArenaEffort,
} from '../public/scripts/arena-reasoning.js';

/** Descriptor shape the server annotates for a verified model. */
const glmDescriptor = { type: 'model', efforts: ['low', 'medium', 'high', 'max'], canDisable: false };

describe('Arena client reasoning helpers', () => {
    test('auto sends nothing', () => {
        expect(resolveArenaEffort('auto', glmDescriptor, 'glm-5p3')).toBeUndefined();
        expect(resolveArenaEffort('', glmDescriptor, 'glm-5p3')).toBeUndefined();
        expect(resolveArenaEffort('  ', glmDescriptor, 'glm-5p3')).toBeUndefined();
    });

    test('minimum maps to the lowest advertised level', () => {
        expect(resolveArenaEffort('min', glmDescriptor, 'glm-5p3')).toBe('low');
        expect(resolveArenaEffort('min', { type: 'model', efforts: ['medium', 'high'] }, 'x')).toBe('medium');
    });

    test('unsupported levels and missing descriptors send nothing', () => {
        expect(resolveArenaEffort('max', { type: 'model', efforts: ['low'] }, 'x')).toBeUndefined();
        expect(resolveArenaEffort('none', glmDescriptor, 'glm-5p3')).toBeUndefined();
        expect(resolveArenaEffort('high', null, 'x')).toBeUndefined();
        expect(resolveArenaEffort('high', { type: 'router', efforts: [] }, 'coding-router-preview')).toBeUndefined();
        expect(resolveArenaEffort('high', { type: 'model' }, 'x')).toBeUndefined();
    });

    test('advertised levels pass through, case-insensitively', () => {
        expect(resolveArenaEffort('low', glmDescriptor, 'glm-5p3')).toBe('low');
        expect(resolveArenaEffort('MAX', glmDescriptor, 'glm-5p3')).toBe('max');
        expect(resolveArenaEffort('high', glmDescriptor, 'glm-5p3')).toBe('high');
    });

    test('router is detected from the descriptor first and the id second', () => {
        expect(isArenaRouter('coding-router-preview')).toBe(true);
        expect(isArenaRouter('glm-5p3', { type: 'router' })).toBe(true);
        expect(isArenaRouter('glm-5p3', glmDescriptor)).toBe(false);
        expect(isArenaRouter('glm-5p3')).toBe(false);
    });

    test('lowestEffort ignores values the gateway does not know', () => {
        expect(lowestEffort(['high', 'low'])).toBe('low');
        expect(lowestEffort(['minimal'])).toBeUndefined();
    });

    test('length truncation without text is a failure', () => {
        expect(isLengthTruncatedWithoutText({ finishReason: 'length', text: '', toolCalls: [] })).toBe(true);
        expect(isLengthTruncatedWithoutText({ finishReason: 'length', text: '   ', toolCalls: [] })).toBe(true);
        expect(isLengthTruncatedWithoutText({ finishReason: 'length', text: null, toolCalls: null })).toBe(true);
    });

    test('text, tool calls, or a normal stop are not failures', () => {
        expect(isLengthTruncatedWithoutText({ finishReason: 'length', text: 'hello', toolCalls: [] })).toBe(false);
        expect(isLengthTruncatedWithoutText({ finishReason: 'length', text: '', toolCalls: [{ id: '1' }] })).toBe(false);
        expect(isLengthTruncatedWithoutText({ finishReason: 'stop', text: '', toolCalls: [] })).toBe(false);
        expect(isLengthTruncatedWithoutText({ finishReason: null, text: '', toolCalls: [] })).toBe(false);
    });

    test('message names the reasoning budget and a concrete suggestion', () => {
        const message = buildEmptyReplyMessage({
            completionTokens: 2048,
            reasoningTokens: 2048,
            maxTokens: 2048,
            maxContext: 32768,
        });

        expect(message).toContain('2,048');
        expect(message).toContain('4,096');
        expect(message).toContain('Reasoning Effort');
    });

    test('suggestion is capped by the known context', () => {
        const message = buildEmptyReplyMessage({
            completionTokens: 2048,
            reasoningTokens: 2048,
            maxTokens: 2048,
            maxContext: 3000,
        });

        expect(message).toContain('3,000');
    });

    test('message without reasoning tokens stays generic', () => {
        const message = buildEmptyReplyMessage({ completionTokens: 100, reasoningTokens: null, maxTokens: 100 });
        expect(message).toContain('Response Length');
        expect(message).not.toContain('Reasoning used');
    });

    test('error carries the token details that explain it', () => {
        const error = new EmptyCompletionError('boom', { completionTokens: 1, reasoningTokens: 1 });
        expect(error).toBeInstanceOf(Error);
        expect(error.name).toBe('EmptyCompletionError');
        expect(error.message).toBe('boom');
        expect(error.details).toEqual({ completionTokens: 1, reasoningTokens: 1 });
    });
});
