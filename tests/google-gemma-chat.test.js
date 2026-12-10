import { afterAll, beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { setConfigFilePath } from '../src/util.js';
import {
    getVertexFullContentUrl,
    normalizeVertexPublisherModels,
    VERTEX_GEMMA_4_MODEL,
} from '../src/endpoints/backends/google-models.js';

const gemini = 'gemini-4-hydrogen';

/**
 * @param {string} _url Upstream URL
 * @param {{ headers: Record<string, string>, body: string }} _options Request parameters
 * @returns {Promise<{ ok: boolean, status: number, statusText: string, body?: Readable | null, json?: () => Promise<object> }>}
 */
async function unexpectedFetch(_url, _options) {
    throw new Error('Unexpected upstream fetch');
}

const upstreamFetch = jest.fn(unexpectedFetch);

setConfigFilePath(fileURLToPath(new URL('../default/config.yaml', import.meta.url)));

jest.unstable_mockModule('node-fetch', () => ({ default: upstreamFetch }));
jest.unstable_mockModule('../src/endpoints/google.js', () => ({
    getProjectIdFromServiceAccount: account => account.project_id,
    getVertexAIAuth: async request => request.body.reverse_proxy
        ? { authType: 'proxy', authHeader: 'Bearer proxy-key' }
        : { authType: 'full', authHeader: 'Bearer vertex-token' },
}));
const secrets = await import('../src/endpoints/secrets.js');
jest.unstable_mockModule('../src/endpoints/secrets.js', () => ({
    ...secrets,
    readSecret: (_, key) => key === secrets.SECRET_KEYS.VERTEXAI_SERVICE_ACCOUNT ? '{"project_id":"example-project"}' : 'studio-key',
}));

describe('Vertex managed Gemma 4 chat', () => {
    test.each([
        [false, 'generateContent'],
        [true, 'streamGenerateContent?alt=sse'],
    ])('routes Gemma 4 globally with stream=%s', (stream, suffix) => {
        expect(getVertexFullContentUrl(VERTEX_GEMMA_4_MODEL, 'example-project', 'us-central1', stream))
            .toBe(`https://aiplatform.googleapis.com/v1/projects/example-project/locations/global/publishers/google/models/${VERTEX_GEMMA_4_MODEL}:${suffix}`);
    });

    test('keeps regular Gemini in the configured region', () => {
        expect(getVertexFullContentUrl(gemini, 'example-project', 'us-central1', false))
            .toBe(`https://us-central1-aiplatform.googleapis.com/v1/projects/example-project/locations/us-central1/publishers/google/models/${gemini}:generateContent`);
    });

    test('normalizes and deduplicates the managed model without losing metadata', () => {
        const row = { name: `publishers/google/models/${VERTEX_GEMMA_4_MODEL}`, id: 'conflicting-id', inputTokenLimit: 262144 };
        expect(normalizeVertexPublisherModels([row, { id: VERTEX_GEMMA_4_MODEL }, { id: null }, { id: gemini }], true)).toEqual([
            { ...row, id: VERTEX_GEMMA_4_MODEL },
            { name: gemini, id: gemini },
        ]);
    });

    test('does not advertise managed Gemma 4 outside Full mode or invent a missing catalog row', () => {
        const row = { name: `publishers/google/models/${VERTEX_GEMMA_4_MODEL}` };
        expect(normalizeVertexPublisherModels([row], false)).toEqual([]);
        expect(normalizeVertexPublisherModels([], true)).toEqual([]);
    });
});

describe('Google Gemma 4 chat routes', () => {
    let server;
    let baseUrl;
    const chunk = 'data: {"candidates":[{"content":{"parts":[{"text":"Hello!"}]}}]}\n\n';

    beforeAll(async () => {
        const { router } = await import('../src/endpoints/backends/chat-completions.js');
        const { getUserDirectories } = await import('../src/users.js');
        const { default: express } = await import('express');
        globalThis.DATA_ROOT = fileURLToPath(new URL('.', import.meta.url));
        const handle = 'test-user';
        const user = {
            directories: getUserDirectories(handle),
            profile: { handle, name: handle, created: 0, password: '', salt: '', enabled: true, admin: false },
        };
        const app = express();
        app.use(express.json());
        app.use((request, _, next) => {
            request.user = user;
            next();
        });
        app.use(router);
        const listener = app.listen(0, '127.0.0.1');
        server = listener;
        await new Promise(resolve => listener.once('listening', resolve));
        const address = listener.address();
        if (!address || typeof address === 'string') {
            throw new Error('Expected a TCP address for the test server');
        }
        baseUrl = `http://127.0.0.1:${address.port}`;
    });

    afterAll(async () => {
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
    });

    beforeEach(() => {
        upstreamFetch.mockReset().mockImplementation(unexpectedFetch);
    });

    function respondToGeneration(stream) {
        upstreamFetch.mockResolvedValueOnce({
            ok: true,
            status: 200,
            statusText: 'OK',
            body: stream ? Readable.from([Buffer.from(chunk)]) : null,
            json: async () => ({ candidates: [{ content: { parts: [{ text: 'Hello!' }] } }] }),
        });
    }

    function post(path, payload) {
        return fetch(`${baseUrl}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
    }

    function generate(payload) {
        return post('/generate', { messages: [{ role: 'user', content: 'Hello' }], ...payload });
    }

    test.each([
        ['gemma-4-31b-it', false],
        ['gemma-4-31b-it', true],
        ['gemma-4-26b-a4b-it', false],
        ['gemma-4-26b-a4b-it', true],
    ])('sends AI Studio model %s with stream=%s', async (model, stream) => {
        respondToGeneration(stream);
        const response = await generate({ chat_completion_source: 'makersuite', model, stream });
        expect(response.status).toBe(200);
        expect(await response.text()).toContain('Hello!');

        const [url, options] = upstreamFetch.mock.calls[0];
        const endpoint = new URL(url);
        expect(endpoint.origin).toBe('https://generativelanguage.googleapis.com');
        expect(endpoint.pathname).toBe(`/v1beta/models/${model}:${stream ? 'streamGenerateContent' : 'generateContent'}`);
        expect(endpoint.searchParams.get('key')).toBe('studio-key');
        expect(endpoint.searchParams.get('alt')).toBe(stream ? 'sse' : null);
        expect(JSON.parse(options.body).contents).toEqual([{ role: 'user', parts: [{ text: 'Hello' }] }]);
    });

    test.each([false, true])('sends Vertex Full Gemma globally with stream=%s', async (stream) => {
        respondToGeneration(stream);
        const response = await generate({
            chat_completion_source: 'vertexai', model: VERTEX_GEMMA_4_MODEL, stream,
            vertexai_auth_mode: 'full', vertexai_region: 'us-central1', reasoning_effort: 'high', include_reasoning: true,
        });
        expect(response.status).toBe(200);
        expect(await response.text()).toContain('Hello!');
        const [url, options] = upstreamFetch.mock.calls[0];
        expect(url).toBe(getVertexFullContentUrl(VERTEX_GEMMA_4_MODEL, 'example-project', 'us-central1', stream));
        expect(options.headers.Authorization).toBe('Bearer vertex-token');
        expect(JSON.parse(options.body).generationConfig).not.toHaveProperty('thinkingConfig');
    });

    test('keeps Vertex Gemini generation in its configured region', async () => {
        respondToGeneration(false);
        const response = await generate({
            chat_completion_source: 'vertexai', model: gemini,
            vertexai_auth_mode: 'full', vertexai_region: 'europe-west4',
        });
        expect(response.status).toBe(200);
        expect(await response.text()).toContain('Hello!');
        expect(upstreamFetch.mock.calls[0][0]).toBe(`https://europe-west4-aiplatform.googleapis.com/v1/projects/example-project/locations/europe-west4/publishers/google/models/${gemini}:generateContent`);
    });

    test('rejects direct Express Gemma without forwarding the request', async () => {
        const response = await generate({ chat_completion_source: 'vertexai', model: VERTEX_GEMMA_4_MODEL, vertexai_auth_mode: 'express' });
        expect(response.status).toBe(400);
        expect((await response.json()).error.message).toContain('requires Full mode');
        expect(upstreamFetch).not.toHaveBeenCalled();
    });

    test('preserves the configured proxy route for generation', async () => {
        respondToGeneration(false);
        const response = await generate({ chat_completion_source: 'vertexai', model: VERTEX_GEMMA_4_MODEL, reverse_proxy: 'https://proxy.example' });
        expect(response.status).toBe(200);
        expect(await response.text()).toContain('Hello!');
        const [url, options] = upstreamFetch.mock.calls[0];
        expect(url).toBe(`https://proxy.example/v1/publishers/google/models/${VERTEX_GEMMA_4_MODEL}:generateContent`);
        expect(options.headers.Authorization).toBe('Bearer proxy-key');
    });

    test('uses the documented Full-mode catalog route and surfaces authorization failures', async () => {
        upstreamFetch.mockResolvedValueOnce({ ok: false, status: 403, statusText: 'Forbidden' });
        const response = await post('/status', { chat_completion_source: 'vertexai', vertexai_auth_mode: 'full' });
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ error: true });
        expect(upstreamFetch).toHaveBeenCalledWith('https://us-central1-aiplatform.googleapis.com/v1beta1/publishers/google/models', {
            headers: { Authorization: 'Bearer vertex-token', 'x-goog-user-project': 'example-project' },
        });
    });
});
