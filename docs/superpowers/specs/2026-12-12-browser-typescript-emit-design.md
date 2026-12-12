# Minimal Browser TypeScript Emit Path

**Status:** Proposed implementation design for Phase 3.2
**Decision:** User selected a minimal emit path and approved the design direction in conversation.

## Goal

Convert one small, stable browser module to TypeScript while preserving the current browser ESM import path and ensuring the browser and Jest execute freshly emitted JavaScript.

## Scope

- Convert `public/scripts/core/message-sound.js` to `public/scripts/core/message-sound.ts` without changing `shouldPlayMessageSound` behavior or its options contract.
- Preserve `public/scripts/core/message-sound.js` as a small ESM compatibility facade that re-exports from generated output.
- Emit unbundled ESM to `public/dist/scripts/core/message-sound.js`, under the existing ignored `public/dist/` directory.
- Use the existing `esbuild` dependency for this single explicit source allowlist. Do not bundle application modules or alter the existing `public/lib.js` bundle.
- Run the shared emitter before server listen, before Jest suites through Jest global setup, and explicitly in the CI type-check job.
- Keep `.js` import specifiers in browser consumers and tests; update `tsconfig.web.json` to type-check the `.ts` source.

## Architecture

Add a shared Node-compatible compiler module that exposes an async emit function. A separate `.mjs` CLI entrypoint invokes it, keeping top-level `await` out of the module imported by Jest. The compiler processes only the allowlisted TypeScript source with `bundle: false`, ESM output, browser platform, and `public/` as the output base so the emitted module retains the source-relative path under `public/dist/`.

The server awaits the shared function during pre-listen setup. A Jest `globalSetup` invokes the same function before test modules load, allowing focused tests and direct Jest invocations to import the existing `.js` facade. The root `compile:web-ts` script and CI type-check job invoke the CLI explicitly as a separate build gate.

The `.js` facade remains at the original URL and re-exports the generated file using a relative `.js` specifier. This keeps `power-user.js` and other browser consumers unchanged. The emitted module is served by the existing static `public/` route.

## Failure and compatibility behavior

- A TypeScript compilation error fails the CLI, Jest global setup, or server pre-listen setup; the app must not begin serving a missing or stale output for the converted module.
- The emitter is deterministic and limited to declared TypeScript entries; it does not delete or rewrite unrelated files under `public/dist/`.
- Existing `.js` consumers remain unchanged. Existing behavior tests continue to exercise the browser-compatible facade and generated output.
- The current strict web type check remains no-emit; emitted JavaScript is a separate runtime artifact.

## Verification

- `npx tsc --noEmit -p tsconfig.web.json` checks the `.ts` source under strict settings.
- The focused Jest test imports the `.js` facade after global setup and verifies the existing gating and force-override behavior.
- Root ESLint checks JavaScript changes and the added build/test setup.
- The relevant Playwright characterization test exercises `playMessageSound` through the browser application after server startup has emitted the module.
- `npm run compile:web-ts` validates the standalone emit command, and the CI type-check job runs it before the existing type checks.

## Rollback

Restore the original JavaScript implementation at `public/scripts/core/message-sound.js`, remove the emitted-source entry and compiler hooks, and remove the `.ts` source from `tsconfig.web.json`. Generated output is ignored and has no consumer after rollback; no user data or persisted application state is involved.

## Out of Scope

- Converting additional frontend modules in the same change.
- Bundling application JavaScript or changing the existing vendor-library bundler.
- Adding a repository-wide TypeScript emit configuration or changing runtime support policy.
