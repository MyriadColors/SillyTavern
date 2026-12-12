import { describe, expect, test } from '@jest/globals';
import {
    annotateArenaModels,
    getArenaReasoning,
    isArenaRouterModel,
    lowestEffort,
    resolveArenaEffort,
} from '../src/arena-models.js';

describe('Arena capability registry', () => {
    test('router is detected from metadata and from the id', () => {
        expect(isArenaRouterModel({ id: 'coding-router-preview' })).toBe(true);
        expect(isArenaRouterModel({ id: 'anything', arena_type: 'coding_router' })).toBe(true);
        expect(isArenaRouterModel({ id: 'glm-5p3', arena_type: 'direct_model' })).toBe(false);
        expect(isArenaRouterModel(null)).toBe(false);
        expect(isArenaRouterModel('glm-5p3')).toBe(false);
    });

    test('router advertises no effort and accepts none', () => {
        const descriptor = getArenaReasoning('coding-router-preview');
        expect(descriptor).not.toBeNull();
        expect(descriptor.type).toBe('router');
        expect(descriptor.efforts).toEqual([]);
        expect(resolveArenaEffort('coding-router-preview', 'high')).toBeUndefined();
    });

    test('verified GLM entry exposes low through max and rejects none', () => {
        const descriptor = getArenaReasoning('glm-5p3');
        expect(descriptor).not.toBeNull();
        expect(descriptor.source).toBe('registry');
        expect(descriptor.efforts).toEqual(['low', 'medium', 'high', 'max']);
        expect(descriptor.canDisable).toBe(false);
        expect(resolveArenaEffort('glm-5p3', 'low')).toBe('low');
        expect(resolveArenaEffort('glm-5p3', 'max')).toBe('max');
        expect(resolveArenaEffort('glm-5p3', 'none')).toBeUndefined();
        expect(resolveArenaEffort('glm-5p3', 'auto')).toBeUndefined();
    });

    test('minimum maps to the lowest advertised effort', () => {
        expect(resolveArenaEffort('glm-5p3', 'min')).toBe('low');
        expect(resolveArenaEffort('glm-5p3', 'minimal')).toBe('low');
    });

    test('unknown models stay capability-less and send nothing', () => {
        expect(getArenaReasoning('mystery-model')).toBeNull();
        expect(resolveArenaEffort('mystery-model', 'high')).toBeUndefined();
        expect(resolveArenaEffort('', 'high')).toBeUndefined();
        expect(resolveArenaEffort('glm-5p3', 42)).toBeUndefined();
        expect(resolveArenaEffort('glm-5p3', 'turbo')).toBeUndefined();
    });

    test('metadata-provided efforts win over the registry', () => {
        const descriptor = getArenaReasoning({ id: 'glm-5p3', reasoning_efforts: ['medium', 'high'] });
        expect(descriptor).not.toBeNull();
        expect(descriptor.source).toBe('metadata');
        expect(descriptor.efforts).toEqual(['medium', 'high']);
        expect(resolveArenaEffort({ id: 'glm-5p3' }, 'low', { reasoning_efforts: ['medium'] })).toBeUndefined();
        expect(resolveArenaEffort({ id: 'glm-5p3' }, 'medium', { reasoning_efforts: ['medium'] })).toBe('medium');
    });

    test('nested capability metadata is accepted', () => {
        const descriptor = getArenaReasoning({ id: 'acme-1', capabilities: { reasoning: { efforts: ['low', 'max'] } } });
        expect(descriptor).not.toBeNull();
        expect(descriptor.efforts).toEqual(['low', 'max']);
        expect(descriptor.source).toBe('metadata');
    });

    test('lowestEffort ignores unknown values', () => {
        expect(lowestEffort(['high', 'low', 'medium'])).toBe('low');
        expect(lowestEffort(['weird', 'max'])).toBe('max');
        expect(lowestEffort([])).toBeUndefined();
    });

    test('annotation adds a descriptor and preserves existing fields', () => {
        const payload = {
            object: 'list',
            data: [
                { id: 'coding-router-preview', object: 'model', arena_type: 'coding_router' },
                { id: 'glm-5p3', object: 'model' },
                { id: 'mystery', object: 'model' },
                { object: 'model' },
            ],
        };

        const result = annotateArenaModels(payload);

        expect(result).toBe(payload);
        expect(payload.data[0].arena_reasoning.type).toBe('router');
        expect(payload.data[1].arena_reasoning.efforts).toEqual(['low', 'medium', 'high', 'max']);
        expect(payload.data[2].arena_reasoning).toBeNull();
        expect(payload.data[3]).not.toHaveProperty('arena_reasoning');
        expect(payload.data[1].object).toBe('model');
        expect(payload).not.toHaveProperty('arena_reasoning');
    });

    test('annotation tolerates an array payload and junk input', () => {
        const list = [{ id: 'glm-5p3' }];
        annotateArenaModels(list);
        expect(list[0].arena_reasoning.source).toBe('registry');

        expect(annotateArenaModels(null)).toBeNull();
        expect(annotateArenaModels('nope')).toBe('nope');
        expect(annotateArenaModels({ data: 'nope' })).toEqual({ data: 'nope' });
    });
});
