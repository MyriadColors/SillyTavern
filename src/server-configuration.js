// @ts-check
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import process from 'node:process';
import util from 'node:util';

/**
 * Applies process-wide HTTP and diagnostic settings from the parsed CLI arguments.
 * @param {import('./command-line.js').CommandLineArguments} cliArgs Parsed command-line arguments
 */
export function configureServerRuntime(cliArgs) {
    util.inspect.defaultOptions.maxArrayLength = null;
    util.inspect.defaultOptions.maxStringLength = null;
    util.inspect.defaultOptions.depth = 4;

    if (!cliArgs.enableIPv6 && !cliArgs.enableIPv4) {
        console.error('error: You can\'t disable all internet protocols: at least IPv6 or IPv4 must be enabled.');
        process.exit(1);
    }

    http.globalAgent = new http.Agent({ keepAlive: cliArgs.enableKeepAlive });
    https.globalAgent = new https.Agent({ keepAlive: cliArgs.enableKeepAlive });
}

/**
 * Sets the DNS resolution order based on the command line arguments.
 * @param {import('./command-line.js').CommandLineArguments} cliArgs Parsed command-line arguments
 */
export function setDnsResolutionOrder(cliArgs) {
    try {
        if (cliArgs.dnsPreferIPv6) {
            dns.setDefaultResultOrder('ipv6first');
            console.log('Preferring IPv6 for DNS resolution');
        } else {
            dns.setDefaultResultOrder('ipv4first');
            console.log('Preferring IPv4 for DNS resolution');
        }
    } catch (error) {
        console.warn('Failed to set DNS resolution order. Possibly unsupported in this Node version.');
    }
}
