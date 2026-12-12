// @ts-check
import path from 'node:path';
import express from 'express';
import multer from 'multer';

import { serverDirectory } from './server-directory.js';
import {
    loginPageMiddleware,
    requireLoginMiddleware,
    shouldRedirectToLogin,
} from './users.js';
import getBundlerServeMiddleware from './middleware/bundler-serve.js';
import cacheBuster from './middleware/cacheBuster.js';
import corsProxyMiddleware from './middleware/corsProxy.js';
import multerMonkeyPatch from './middleware/multerMonkeyPatch.js';
import userCssMiddleware from './middleware/userCss.js';
import { getVersion } from './util.js';
import { UPLOADS_DIRECTORY } from './constants.js';
import { router as usersPublicRouter } from './endpoints/users-public.js';
import { redirectDeprecatedEndpoints, setupPrivateEndpoints } from './server-startup.js';

/**
 * Registers public and authenticated HTTP routes in the established order.
 * @param {import('express').Express} app Express application
 * @param {import('./command-line.js').CommandLineArguments} cliArgs Parsed command-line arguments
 * @returns {import('express').RequestHandler & {runCompiler: () => Promise<void>}} Frontend bundler middleware
 */
export function registerServerRoutes(app, cliArgs) {
    // Static files
    // Host index page
    app.get('/', cacheBuster.middleware, (request, response) => {
        if (shouldRedirectToLogin(request)) {
            const query = request.url.split('?')[1];
            const redirectUrl = query ? `/login?${query}` : '/login';
            return response.redirect(redirectUrl);
        }

        return response.sendFile('index.html', { root: path.join(serverDirectory, 'public') });
    });

    // Callback endpoint for OAuth PKCE flows (e.g. OpenRouter)
    app.get('/callback/:source?', (request, response) => {
        const source = request.params.source;
        const query = request.url.split('?')[1];
        const searchParams = new URLSearchParams();
        source && searchParams.set('source', source);
        query && searchParams.set('query', query);
        const callbackPath = `/?${searchParams.toString()}`;
        return response.redirect(307, callbackPath);
    });

    // Host login page
    app.get('/login', loginPageMiddleware);

    // Host frontend assets
    const bundlerMiddleware = getBundlerServeMiddleware();
    app.use(bundlerMiddleware);
    app.use(userCssMiddleware);
    app.use(express.static(path.join(serverDirectory, 'public'), {}));

    // Public API
    app.use('/api/users', usersPublicRouter);

    // Everything below this line requires authentication
    app.use(requireLoginMiddleware);
    app.post('/api/ping', (request, response) => {
        if (request.query.extend && request.session) {
            request.session.touch = Date.now();
        }

        response.sendStatus(204);
    });

    if (cliArgs.enableCorsProxy) {
        app.use('/proxy/:url(*)', corsProxyMiddleware);
    } else {
        app.use('/proxy/:url(*)', async (_, res) => {
            const message = 'CORS proxy is disabled. Enable it in config.yaml or use the --corsProxy flag.';
            console.log(message);
            res.status(404).send(message);
        });
    }

    // File uploads
    const uploadsPath = path.join(cliArgs.dataRoot, UPLOADS_DIRECTORY);
    app.use(multer({ dest: uploadsPath, limits: { fieldSize: 500 * 1024 * 1024 } }).single('avatar'));
    app.use(multerMonkeyPatch);

    app.get('/version', async function (_, response) {
        const data = await getVersion();
        response.send(data);
    });

    redirectDeprecatedEndpoints(app);
    setupPrivateEndpoints(app);

    return bundlerMiddleware;
}
