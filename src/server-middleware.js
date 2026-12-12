// @ts-check
import cors from 'cors';
import compression from 'compression';
import cookieSession from 'cookie-session';
import responseTime from 'response-time';
import helmet from 'helmet';
import bodyParser from 'body-parser';

import { getCookieSecret, getCookieSessionName, getSessionCookieAge, setUserDataMiddleware } from './users.js';
import basicAuthMiddleware from './middleware/basicAuth.js';
import getWhitelistMiddleware from './middleware/whitelist.js';
import accessLoggerMiddleware from './middleware/accessLogWriter.js';
import hostWhitelistMiddleware from './middleware/hostWhitelist.js';
import { getConfigValue } from './util.js';

/**
 * Registers the global Express middleware in the established order.
 * @param {import('express').Express} app Express application
 * @param {import('./command-line.js').CommandLineArguments} cliArgs Parsed command-line arguments
 * @returns {Promise<void>}
 */
export async function registerServerMiddleware(app, cliArgs) {
    app.use(helmet({
        contentSecurityPolicy: false,
    }));
    app.use(compression({ level: 1 }));
    app.use(responseTime());

    app.use(bodyParser.json({ limit: '500mb' }));
    app.use(bodyParser.urlencoded({ extended: true, limit: '500mb' }));

    // CORS Settings //
    const corsEnabled = getConfigValue('cors.enabled', true, 'boolean');
    if (corsEnabled) {
        const corsOrigin = getConfigValue('cors.origin', 'null');
        const corsMethods = getConfigValue('cors.methods', ['OPTIONS']);
        const corsAllowedHeaders = getConfigValue('cors.allowedHeaders', []);
        const corsExposedHeaders = getConfigValue('cors.exposedHeaders', []);
        const corsCredentials = getConfigValue('cors.credentials', false, 'boolean');
        const corsMaxAge = getConfigValue('cors.maxAge', null, 'number');

        /** @type {cors.CorsOptions} */
        const corsOptions = {
            origin: corsOrigin,
            methods: corsMethods,
            credentials: corsCredentials,
        };
        if (Array.isArray(corsAllowedHeaders) && corsAllowedHeaders.length > 0) {
            corsOptions.allowedHeaders = corsAllowedHeaders;
        }
        if (Array.isArray(corsExposedHeaders) && corsExposedHeaders.length > 0) {
            corsOptions.exposedHeaders = corsExposedHeaders;
        }
        if (corsMaxAge !== null && Number.isInteger(corsMaxAge)) {
            corsOptions.maxAge = corsMaxAge;
        }
        app.use(cors(corsOptions));
    }

    if (cliArgs.listen && cliArgs.basicAuthMode) {
        app.use(basicAuthMiddleware);
    }

    if (cliArgs.whitelistMode) {
        const whitelistMiddleware = await getWhitelistMiddleware();
        app.use(whitelistMiddleware);
    }

    app.use(hostWhitelistMiddleware);

    if (cliArgs.listen) {
        app.use(accessLoggerMiddleware());
    }

    app.use(cookieSession({
        name: getCookieSessionName(),
        sameSite: 'lax',
        httpOnly: true,
        maxAge: getSessionCookieAge(),
        secret: getCookieSecret(globalThis.DATA_ROOT),
    }));

    /** @type {import('express').RequestHandler} */
    const userDataMiddleware = (request, response, next) => {
        void setUserDataMiddleware(request, response, next);
    };
    app.use(userDataMiddleware);
}
