/* global globalThis */
import { afterAll, beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { setConfigFilePath } from '../src/util.js';

const upstreamFetch = jest.fn(async () => {
    throw new Error('Unexpected upstream fetch');
});

/** Key returned by the mocked readSecret for the Arena slot. */
let arenaKey = 'arena-key';

setConfigFilePath(fileURLToPath(new URL('../default/config.yaml', import.meta.url)));

jest.unstable_mockModule('node-fetch', () => ({ default: upstreamFetch }));

const secrets = await import('../src/endpoints/secrets.js');
jest.unstable_mockModule('../src/endpoints/secrets.js', () => ({
    ...secrets,
    readSecret: (_directories, key) => key === secrets.SECRET_KEYS.ARENA ? arenaKey : undefined,
}));

/**
 * Builds a JSON upstream response.
 * @param {object} payload Response body
 * @param {number} [status=200] HTTP status
 * @returns {object} Fetch-like response
 */
function jsonResponse(payload, status = 200) {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: status === 200 ? 'OK' : 'Error',
        json: async () => payload,
        text: async () => JSON.stringify(payload),
    };
}

describe('Arena chat completion routes', () => {
    let server;
    let baseUrl;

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
        arenaKey = 'arena-key';
        upstreamFetch.mockReset();
        upstreamFetch.mockImplementation(async () => {
            throw new Error('Unexpected upstream fetch');
        });
    });

    /**
     * Posts a JSON payload to a route on the test server.
     * @param {string} path Route path
     * @param {object} payload Request body
     * @returns {Promise<Response>} Fetch response
     */
    function post(path, payload) {
        return fetch(`${baseUrl}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
    }

    describe('status', () => {
        test('lists models with a bearer key', async () => {
            upstreamFetch.mockResolvedValueOnce(jsonResponse({
                object: 'list',
                data: [
                    { id: 'coding-router-preview', object: 'model' },
                    { id: 'claude-sonnet-4-5', object: 'model' },
                ],
            }));

            const response = await post('/status', { chat_completion_source: 'arena' });
            expect(response.status).toBe(200);

            const body = await response.json();
            expect(body.data.map(model => model.id)).toEqual(['coding-router-preview', 'claude-sonnet-4-5']);

            const [url, options] = upstreamFetch.mock.calls[0];
            expect(url.toString()).toBe('https://api.arena.ai/v1/models');
            expect(options.headers.Authorization).toBe('Bearer arena-key');
        });

        test('uses the reverse proxy URL and password when set', async () => {
            upstreamFetch.mockResolvedValueOnce(jsonResponse({ data: [] }));

            const response = await post('/status', {
                chat_completion_source: 'arena',
                reverse_proxy: 'https://proxy.example/v1',
                proxy_password: 'proxy-key',
            });
            expect(response.status).toBe(200);

            const [url, options] = upstreamFetch.mock.calls[0];
            expect(url.toString()).toBe('https://proxy.example/v1/models');
            expect(options.headers.Authorization).toBe('Bearer proxy-key');
        });

        test('annotates models with their reasoning capability', async () => {
            upstreamFetch.mockResolvedValueOnce(jsonResponse({
                object: 'list',
                data: [
                    { id: 'coding-router-preview', object: 'model', arena_type: 'coding_router' },
                    { id: 'glm-5p3', object: 'model' },
                    { id: 'unverified-model', object: 'model' },
                ],
            }));

            const response = await post('/status', { chat_completion_source: 'arena' });
            expect(response.status).toBe(200);

            const body = await response.json();
            expect(body.data[0].arena_reasoning.type).toBe('router');
            expect(body.data[1].arena_reasoning.efforts).toEqual(['low', 'medium', 'high', 'max']);
            expect(body.data[2].arena_reasoning).toBeNull();
        });

        test('rejects a missing key without calling upstream', async () => {
            arenaKey = '';

            const response = await post('/status', { chat_completion_source: 'arena' });
            expect(response.status).toBe(400);
            expect(upstreamFetch).not.toHaveBeenCalled();
        });
    });

    describe('generate', () => {
        test('sends a non-streaming request without stream options', async () => {
            upstreamFetch.mockResolvedValueOnce(jsonResponse({
                choices: [{ index: 0, message: { role: 'assistant', content: 'Hello!' } }],
                usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
            }));

            const response = await post('/generate', {
                chat_completion_source: 'arena',
                model: 'claude-sonnet-4-5',
                messages: [{ role: 'user', content: 'Hello' }],
                stream: false,
            });
            expect(response.status).toBe(200);

            const body = await response.json();
            expect(body.choices[0].message.content).toBe('Hello!');

            const [url, options] = upstreamFetch.mock.calls[0];
            expect(url).toBe('https://api.arena.ai/v1/chat/completions');
            expect(options.headers.Authorization).toBe('Bearer arena-key');

            const payload = JSON.parse(options.body);
            expect(payload.model).toBe('claude-sonnet-4-5');
            expect(payload.stream).toBe(false);
            expect(payload.stream_options).toBeUndefined();
        });

        test('asks for usage in the final streaming chunk', async () => {
            const chunk = 'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\ndata: [DONE]\n\n';
            upstreamFetch.mockResolvedValueOnce({
                ok: true,
                status: 200,
                statusText: 'OK',
                body: Readable.from([Buffer.from(chunk)]),
                json: async () => ({}),
            });

            const response = await post('/generate', {
                chat_completion_source: 'arena',
                model: 'coding-router-preview',
                messages: [{ role: 'user', content: 'Hello' }],
                stream: true,
            });
            expect(response.status).toBe(200);
            expect(await response.text()).toContain('"content":"Hi"');

            const [, options] = upstreamFetch.mock.calls[0];
            const payload = JSON.parse(options.body);
            expect(payload.stream).toBe(true);
            expect(payload.stream_options).toEqual({ include_usage: true });
        });

        test('surfaces a sanitized upstream error message', async () => {
            upstreamFetch.mockResolvedValueOnce({
                ok: false,
                status: 400,
                statusText: 'Bad Request',
                text: async () => JSON.stringify({
                    error: { message: 'Unsupported parameter <script>alert(1)</script> for this model' },
                }),
            });

            const response = await post('/generate', {
                chat_completion_source: 'arena',
                model: 'claude-sonnet-4-5',
                messages: [{ role: 'user', content: 'Hello' }],
                stream: false,
            });

            const body = await response.json();
            expect(body.error.message).toBe('Unsupported parameter alert(1) for this model');
            expect(body.quota_error).toBe(false);
        });

        test('keeps angle brackets that do not form a tag', async () => {
            upstreamFetch.mockResolvedValueOnce({
                ok: false,
                status: 400,
                statusText: 'Bad Request',
                text: async () => JSON.stringify({ error: { message: 'max_tokens must be > 0 and < 4096' } }),
            });

            const response = await post('/generate', {
                chat_completion_source: 'arena',
                model: 'claude-sonnet-4-5',
                messages: [{ role: 'user', content: 'Hello' }],
                stream: false,
            });

            const body = await response.json();
            expect(body.error.message).toBe('max_tokens must be > 0 and < 4096');
        });

        test('caps long upstream error messages', async () => {
            upstreamFetch.mockResolvedValueOnce({
                ok: false,
                status: 400,
                statusText: 'Bad Request',
                text: async () => JSON.stringify({ error: { message: 'x'.repeat(400) } }),
            });

            const response = await post('/generate', {
                chat_completion_source: 'arena',
                model: 'claude-sonnet-4-5',
                messages: [{ role: 'user', content: 'Hello' }],
                stream: false,
            });

            const body = await response.json();
            expect(body.error.message).toHaveLength(301);
            expect(body.error.message.endsWith('…')).toBe(true);
        });

        test('keeps quota errors detectable', async () => {
            upstreamFetch.mockResolvedValueOnce({
                ok: false,
                status: 429,
                statusText: 'Too Many Requests',
                text: async () => JSON.stringify({
                    error: { message: 'You exceeded your current quota', type: 'insufficient_quota' },
                }),
            });

            const response = await post('/generate', {
                chat_completion_source: 'arena',
                model: 'claude-sonnet-4-5',
                messages: [{ role: 'user', content: 'Hello' }],
                stream: false,
            });

            const body = await response.json();
            expect(body.quota_error).toBe(true);
            expect(body.error.message).toBe('You exceeded your current quota');
        });

        test('falls back to the status text when the body has no message', async () => {
            upstreamFetch.mockResolvedValueOnce({
                ok: false,
                status: 500,
                statusText: 'Internal Server Error',
                text: async () => '',
            });

            const response = await post('/generate', {
                chat_completion_source: 'arena',
                model: 'claude-sonnet-4-5',
                messages: [{ role: 'user', content: 'Hello' }],
                stream: false,
            });

            const body = await response.json();
            expect(body.error.message).toBe('Internal Server Error');
        });
    });

    describe('trailing prefill', () => {
        /**
         * Posts a generate response and returns the upstream request body.
         * @param {string} model Model id
         * @param {object[]} messages Messages to send
         * @returns {Promise<any>} Parsed upstream request body
         */
        async function captureMessages(model, messages) {
            upstreamFetch.mockResolvedValueOnce(jsonResponse({
                choices: [{ index: 0, message: { role: 'assistant', content: 'ok' } }],
            }));

            await post('/generate', {
                chat_completion_source: 'arena',
                model,
                messages,
                stream: false,
            });

            const [, options] = upstreamFetch.mock.calls[0];
            return JSON.parse(options.body);
        }

        test('merges a trailing assistant turn into the user turn on Gemini 4', async () => {
            const payload = await captureMessages('gemini-4-hydrogen', [
                { role: 'user', content: 'Hi' },
                { role: 'assistant', content: 'Prefill' },
            ]);

            expect(payload.messages).toEqual([{ role: 'user', content: 'Hi\n\nPrefill' }]);
        });

        test('merges on other no-prefill Gemini models', async () => {
            const payload = await captureMessages('gemini-3.8-flash', [
                { role: 'user', content: 'Hi' },
                { role: 'assistant', content: 'Prefill' },
            ]);

            expect(payload.messages).toEqual([{ role: 'user', content: 'Hi\n\nPrefill' }]);
        });

        test('retags a lone assistant message instead of dropping it', async () => {
            const payload = await captureMessages('gemini-4-hydrogen', [
                { role: 'assistant', content: 'Only assistant' },
            ]);

            expect(payload.messages).toEqual([{ role: 'user', content: 'Only assistant' }]);
        });

        test('keeps inline media while merging onto a string content turn', async () => {
            const image = { type: 'image_url', image_url: { url: 'data:image/png;base64,abc' } };
            const payload = await captureMessages('gemini-4-hydrogen', [
                { role: 'user', content: 'Look' },
                { role: 'assistant', content: [{ type: 'text', text: 'and continue' }, image] },
            ]);

            expect(payload.messages).toHaveLength(1);
            expect(payload.messages[0].role).toBe('user');
            expect(payload.messages[0].content).toEqual([
                { type: 'text', text: 'Look\n\nand continue' },
                image,
            ]);
        });

        for (const model of ['claude-sonnet-4-5', 'glm-5p3']) {
            test(`leaves a trailing assistant turn alone on ${model}`, async () => {
                upstreamFetch.mockClear();

                const payload = await captureMessages(model, [
                    { role: 'user', content: 'Hi' },
                    { role: 'assistant', content: 'Prefill' },
                ]);

                expect(payload.messages).toEqual([
                    { role: 'user', content: 'Hi' },
                    { role: 'assistant', content: 'Prefill' },
                ]);
            });
        }

        test('leaves a trailing tool call sequence alone', async () => {
            const toolCalls = [{ id: 'call_1', type: 'function', function: { name: 'f', arguments: '{}' } }];
            const payload = await captureMessages('gemini-4-hydrogen', [
                { role: 'user', content: 'Run it' },
                { role: 'assistant', content: '', tool_calls: toolCalls },
            ]);

            expect(payload.messages).toHaveLength(2);
            expect(payload.messages[1].role).toBe('assistant');
            expect(payload.messages[1].tool_calls).toEqual(toolCalls);
        });
    });

    describe('reasoning effort', () => {
        /**
         * Posts a generate request and returns the upstream request body.
         * @param {object} overrides Extra request fields
         * @returns {Promise<object>} Parsed upstream request body
         */
        async function capturePayload(overrides) {
            upstreamFetch.mockResolvedValueOnce(jsonResponse({
                choices: [{ index: 0, message: { role: 'assistant', content: 'ok' } }],
            }));

            await post('/generate', {
                chat_completion_source: 'arena',
                messages: [{ role: 'user', content: 'Hello' }],
                stream: false,
                ...overrides,
            });

            const [, options] = upstreamFetch.mock.calls[0];
            return JSON.parse(options.body);
        }

        test('forwards an effort the selected model advertises', async () => {
            const payload = await capturePayload({ model: 'glm-5p3', reasoning_effort: 'low' });
            expect(payload.reasoning_effort).toBe('low');
        });

        test('maps minimum to the lowest advertised level', async () => {
            const payload = await capturePayload({ model: 'glm-5p3', reasoning_effort: 'min' });
            expect(payload.reasoning_effort).toBe('low');
        });

        test('drops an effort the selected model rejects', async () => {
            const payload = await capturePayload({ model: 'glm-5p3', reasoning_effort: 'none' });
            expect(payload.reasoning_effort).toBeUndefined();
        });

        test('drops effort for a model without a verified entry', async () => {
            const payload = await capturePayload({ model: 'claude-sonnet-4-5', reasoning_effort: 'high' });
            expect(payload.reasoning_effort).toBeUndefined();
        });

        test('never sends effort for the router', async () => {
            const payload = await capturePayload({ model: 'coding-router-preview', reasoning_effort: 'high' });
            expect(payload.reasoning_effort).toBeUndefined();
        });

        test('sends nothing for auto', async () => {
            const payload = await capturePayload({ model: 'glm-5p3', reasoning_effort: 'auto' });
            expect(payload.reasoning_effort).toBeUndefined();
        });
    });
});
