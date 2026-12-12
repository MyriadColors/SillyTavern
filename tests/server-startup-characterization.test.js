import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { setConfigFilePath } from '../src/util.js';

setConfigFilePath(fileURLToPath(new URL('../default/config.yaml', import.meta.url)));

let server;
let redirectServer;
let baseUrl;
let redirectBaseUrl;

beforeAll(async () => {
    const { default: express } = await import('express');
    const { redirectDeprecatedEndpoints } = await import('../src/server-startup.js');
    const { registerServerRoutes } = await import('../src/server-routes.js');
    const app = express();
    registerServerRoutes(app, { dataRoot: os.tmpdir(), enableCorsProxy: false });
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') {
        throw new Error('Expected a TCP address for the startup characterization server');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;

    const redirectApp = express();
    redirectDeprecatedEndpoints(redirectApp);
    redirectServer = redirectApp.listen(0, '127.0.0.1');
    await new Promise(resolve => redirectServer.once('listening', resolve));
    const redirectAddress = redirectServer.address();
    if (!redirectAddress || typeof redirectAddress === 'string') {
        throw new Error('Expected a TCP address for the redirect characterization server');
    }
    redirectBaseUrl = `http://127.0.0.1:${redirectAddress.port}`;
});

afterAll(async () => {
    if (server) {
        await new Promise(resolve => server.close(resolve));
    }
    if (redirectServer) {
        await new Promise(resolve => redirectServer.close(resolve));
    }
});

describe('server startup route characterization', () => {
    test('deprecated POST routes preserve the method with a permanent redirect', async () => {
        const response = await fetch(`${redirectBaseUrl}/savechat`, {
            method: 'POST',
            redirect: 'manual',
        });

        expect(response.status).toBe(308);
        expect(response.headers.get('location')).toBe('/api/chats/save');
    });

    test('public OAuth callback route preserves source and query parameters', async () => {
        const response = await fetch(`${baseUrl}/callback/openrouter?code=fixture`, {
            redirect: 'manual',
        });

        expect(response.status).toBe(307);
        expect(response.headers.get('location')).toBe('/?source=openrouter&query=code%3Dfixture');
    });
});
