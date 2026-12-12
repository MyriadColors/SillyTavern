# Third-party ESM extension compatibility

This checklist describes the supported browser-side ESM extension contract. Extensions should use documented APIs exposed by `SillyTavern.getContext()` and should not import internal SillyTavern modules from the application source tree.

## Versioned APIs

Public APIs expose a numeric `apiVersion` where a specific extension API contract is versioned. Check that version before calling the API. The custom provider API is the current example: `SillyTavern.getContext().customProviders.apiVersion` is `1`.

An API version changes when the documented shape or behavior becomes incompatible. Internal module paths, implementation details, and undocumented globals are not covered by this compatibility promise.

## Deprecation policy

When a public API is deprecated, document its replacement and mark the old API as deprecated in a public release. Keep the old API working for at least one subsequent stable release after the deprecation is published. Remove it only with a migration note in the release documentation. Security or data-integrity issues may require an earlier removal; document the reason and migration impact when that exception is necessary.

## Extension author checklist

- [ ] Use ESM entrypoints declared by the extension manifest.
- [ ] Use `SillyTavern.getContext()` and documented context APIs; do not depend on internal source-module imports.
- [ ] Check each API's `apiVersion` before using it, and fail with a clear message if the version is unsupported.
- [ ] Register resources during the documented activation/enabling lifecycle and retain returned cleanup handles.
- [ ] Release registrations and listeners during disable, delete, and cleanup lifecycle hooks; make cleanup safe to call repeatedly.
- [ ] Treat extension code as trusted executable JavaScript, not as sandboxed code.
- [ ] Keep external service calls and credentials under the extension user's explicit configuration; never embed credentials in the extension.
- [ ] Test activation, update, disable, and repeated cleanup against a local fixture before release.

## Core compatibility checklist

- [ ] Keep the public ESM entrypoint and documented context methods stable within an API version.
- [ ] Add a focused fixture test for each versioned API and its lifecycle behavior.
- [ ] Reject unsupported API versions before registration or mutation.
- [ ] Preserve owner scoping so disabling one extension cannot remove another extension's registrations.
- [ ] Include a migration note and the deprecation window for any planned public API removal.
