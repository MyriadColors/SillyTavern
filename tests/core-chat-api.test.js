import { afterAll, beforeAll, describe, expect, jest, test } from '@jest/globals';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setConfigFilePath } from '../src/util.js';

process.env.SILLYTAVERN_BACKUPS_CHAT_ENABLED = 'false';
process.env.SILLYTAVERN_BACKUPS_CHAT_MAXTOTALBACKUPS = '-1';
process.env.SILLYTAVERN_BACKUPS_CHAT_THROTTLEINTERVAL = '0';
process.env.SILLYTAVERN_BACKUPS_CHAT_CHECKINTEGRITY = 'true';
setConfigFilePath(fileURLToPath(new URL('../default/config.yaml', import.meta.url)));

const upstreamRequests = [];
let upstreamServer;
let appServer;
let tempRoot;
let apiBase;
let upstreamBase;

const safeFetch = async (url, options) => {
    const target = new URL(url);
    if (target.hostname !== '127.0.0.1') {
        throw new Error(`Unexpected non-local provider request: ${target.hostname}`);
    }
    return fetch(url, options);
};

jest.unstable_mockModule('node-fetch', () => ({ default: safeFetch }));

beforeAll(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'st-core-api-'));
    const directories = {
        root: tempRoot,
        chats: path.join(tempRoot, 'chats'),
        backups: path.join(tempRoot, 'backups'),
        worlds: path.join(tempRoot, 'worlds'),
    };
    for (const directory of Object.values(directories)) {
        fs.mkdirSync(directory, { recursive: true });
    }

    upstreamServer = http.createServer(async (request, response) => {
        let requestBody = '';
        for await (const chunk of request) {
            requestBody += chunk;
        }
        upstreamRequests.push(JSON.parse(requestBody));
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({
            choices: [{ index: 0, message: { role: 'assistant', content: 'Mock response' } }],
            model: 'fixture-model',
        }));
    });
    upstreamServer.listen(0, '127.0.0.1');
    await new Promise(resolve => upstreamServer.once('listening', resolve));
    const upstreamAddress = upstreamServer.address();
    if (!upstreamAddress || typeof upstreamAddress === 'string') {
        throw new Error('Expected a TCP address for the mock provider');
    }
    upstreamBase = `http://127.0.0.1:${upstreamAddress.port}/v1`;

    const [{ default: express }, { router: chatsRouter }, { router: completionsRouter }, { router: worldInfoRouter }] = await Promise.all([
        import('express'),
        import('../src/endpoints/chats.js'),
        import('../src/endpoints/backends/chat-completions.js'),
        import('../src/endpoints/worldinfo.js'),
    ]);

    const app = express();
    app.use(express.json());
    app.use((request, _response, next) => {
        request.user = {
            profile: { handle: 'phase-zero-test' },
            directories,
        };
        next();
    });
    app.use('/api/chats', chatsRouter);
    app.use('/api/backends/chat-completions', completionsRouter);
    app.use('/api/worldinfo', worldInfoRouter);
    appServer = app.listen(0, '127.0.0.1');
    await new Promise(resolve => appServer.once('listening', resolve));
    const appAddress = appServer.address();
    if (!appAddress || typeof appAddress === 'string') {
        throw new Error('Expected a TCP address for the test API');
    }
    apiBase = `http://127.0.0.1:${appAddress.port}`;
});

afterAll(async () => {
    if (appServer) {
        await new Promise(resolve => appServer.close(resolve));
    }
    if (upstreamServer) {
        await new Promise(resolve => upstreamServer.close(resolve));
    }
    if (tempRoot) {
        fs.rmSync(tempRoot, { recursive: true, force: true });
    }
});

async function postJson(url, body) {
    return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
}

describe('core API smoke', () => {
    test('creates and reloads a chat after a mock completion', async () => {
        const createResponse = await postJson(`${apiBase}/api/chats/get`, { avatar_url: 'Fixture.png' });
        expect(createResponse.status).toBe(200);
        expect(await createResponse.json()).toEqual({});

        const generationResponse = await postJson(`${apiBase}/api/backends/chat-completions/generate`, {
            api: 'custom',
            chat_completion_source: 'custom',
            custom_url: upstreamBase,
            model: 'fixture-model',
            messages: [{ role: 'user', content: 'Hello from the smoke test' }],
            stream: false,
            custom_auth: {
                version: 1,
                auth: { mode: 'none' },
                credential: { mode: 'none' },
            },
        });
        expect(generationResponse.status).toBe(200);
        const generation = await generationResponse.json();
        expect(generation.choices[0].message.content).toBe('Mock response');
        expect(upstreamRequests).toHaveLength(1);
        expect(upstreamRequests[0].messages).toEqual([{ role: 'user', content: 'Hello from the smoke test' }]);

        const chat = [
            { user_name: 'User', character_name: 'Fixture', chat_metadata: {} },
            { name: 'User', is_user: true, mes: 'Hello from the smoke test' },
            { name: 'Fixture', is_user: false, mes: generation.choices[0].message.content },
        ];
        chat.push(
            { name: 'User', is_user: true, mes: 'Follow-up from the smoke test' },
            { name: 'Fixture', is_user: false, mes: 'Second mock response' },
        );
        const saveResponse = await postJson(`${apiBase}/api/chats/save`, {
            avatar_url: 'Fixture.png',
            file_name: 'phase-zero-smoke',
            chat,
        });
        expect(saveResponse.status).toBe(200);
        expect(await saveResponse.json()).toEqual({ ok: true });

        const reloadResponse = await postJson(`${apiBase}/api/chats/get`, {
            avatar_url: 'Fixture.png',
            file_name: 'phase-zero-smoke',
        });
        expect(reloadResponse.status).toBe(200);
        expect(await reloadResponse.json()).toEqual([
            { user_name: 'User', character_name: 'Fixture', chat_metadata: {} },
            { name: 'User', is_user: true, mes: 'Hello from the smoke test' },
            { name: 'Fixture', is_user: false, mes: 'Mock response' },
            { name: 'User', is_user: true, mes: 'Follow-up from the smoke test' },
            { name: 'Fixture', is_user: false, mes: 'Second mock response' },
        ]);
    });

    test('round-trips a world-info entry through the API', async () => {
        const worldInfo = {
            name: 'Phase Zero Fixture',
            entries: {
                '0': { uid: 0, content: 'Synthetic world-info content', key: ['fixture'] },
            },
        };
        const editResponse = await postJson(`${apiBase}/api/worldinfo/edit`, {
            name: 'phase-zero-world',
            data: worldInfo,
        });
        expect(editResponse.status).toBe(200);
        expect(await editResponse.json()).toEqual({ ok: true });

        const getResponse = await postJson(`${apiBase}/api/worldinfo/get`, { name: 'phase-zero-world' });
        expect(getResponse.status).toBe(200);
        expect(await getResponse.json()).toEqual(worldInfo);
    });
});
