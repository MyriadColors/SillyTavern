import 'node:dns';

declare module 'node:dns' {
    export function setDefaultResultOrder(order: 'ipv4first' | 'ipv6first' | 'verbatim'): void;
}
