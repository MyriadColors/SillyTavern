# Phase 3.3 Behavior Contracts — Implementation Plan

**RequestFeedback:** true
**UserFacing:** true

> **For agentic workers:** Implement natively in the current session. Keep all Phase 3.3 changes in exactly one local commit.

**Goal:** Complete Task 3.3's prompt, macro, world-info, chat, and provider behavior coverage without introducing a new testing subsystem.

**Architecture:** Add focused tests at existing boundaries: browser E2E for story-string and world-info prompt-helper behavior, Jest for chat snapshot persistence and pure provider conversions. Permit production changes only when a test exposes a directly related defect; do not add a new production seam, dependency, endpoint, or public contract.

**Tech Stack:** Jest, Playwright, existing local HTTP mock, existing TypeScript checks, ESLint.

**Spec:** `/home/pedrot/.opencode/plan/sillytavern-modernization.md`, Task 3.3; interview decisions in this conversation.

## Resolved Decisions

- Keep all work in one local commit.
- If tests expose a defect, include a directly related fix, including coordinated changes across existing related modules when required; pause rather than redesign a public contract or add a subsystem.
- Expand macro tests with a boundary matrix, not a duplicate of the full macro corpus.
- Expand provider conversion coverage across every provider-facing converter family already present in `tests/prompt-converters.test.js`.
- Test world-info insertion at the `getWorldInfoPrompt` helper boundary, not through a full generation request.
- Test chat append as an in-memory full-snapshot change followed by API save and reload; there is no append endpoint.

## Global Constraints

- Use existing test infrastructure and seams; add no dependencies or credentials.
- Keep world-info and chat fixtures synthetic and isolated; restore or delete created state in cleanup paths.
- Preserve established contracts unless a failing test proves a directly related defect.
- Make exactly one local commit after final verification.

## Review Focus

- Prompt fields that are absent, empty, or present must render deterministically, including separator and trailing-newline behavior.
- Macro parser boundary cases must distinguish nested valid input from empty, malformed, or incomplete syntax.
- World-info helper results must include only enabled entries matching the supplied chat; disabled and non-matching entries must be absent.
- The chat snapshot must retain chronological message order after appending, saving, and reloading.
- Provider conversion matrices must cover each existing provider-facing converter without sending remote requests or asserting unsupported shapes.

---

### Task 1: Prompt construction and optional fields

**Files:**
- Modify: `tests/frontend/MacroStoryString.e2e.js`

**Interfaces:** Reuse `renderStoryString` and the existing `testSetup.awaitST` browser harness; keep production APIs unchanged unless a directly related defect is exposed.

- [ ] Add `renders optional prompt fields in stable story-string output` with fixed populated, empty, and absent fields; assert the exact output, including newline behavior.
- [ ] Run the focused Playwright file and check the result before proceeding.

### Task 2: Macro parser boundary matrix

**Files:**
- Modify: `tests/frontend/MacroParser.e2e.js`
- Modify: `tests/frontend/MacroEngine.e2e.js` only where evaluation behavior is needed to distinguish parsed syntax from resolved output.

**Interfaces:** Reuse the current parser and macro-engine browser APIs.

- [ ] Add a compact table of boundary inputs covering valid nested syntax, empty argument values, invalid identifiers, incomplete macros, and nested malformed syntax.
- [ ] Assert both parsed structure or error behavior and final evaluation where the case crosses the parser/evaluator boundary.
- [ ] Run the focused macro parser and engine Playwright files.

### Task 3: World-info prompt-helper insertion

**Files:**
- Create: `tests/frontend/WorldInfoPromptInsertion.e2e.js`
- Reuse: `tests/frontend/frontent-test-utils.js`

**Interfaces:** Use existing browser world-info create/save/delete functions, selection state, and `getWorldInfoPrompt`; do not add production exports or test-only seams.

- [ ] Add `returns only enabled matching entries from the prompt helper` using a uniquely named synthetic world and trigger text.
- [ ] Assert the enabled matching content is returned, then assert disabled and enabled-but-non-matching entries are absent.
- [ ] Restore the prior selected-world state and delete the fixture in `finally` cleanup.
- [ ] Run the focused Playwright file against an isolated server data root.

### Task 4: Chat append/save/reload snapshot

**Files:**
- Modify: `tests/core-chat-api.test.js`

**Interfaces:** Reuse the existing temporary directories, local API server, and `postJson` helper.

- [ ] Extend the create-and-reload flow by appending a second user/assistant exchange to the in-memory chat array, saving the full snapshot, reloading it, and asserting the exact ordered chat.
- [ ] Run `npm run test:unit --prefix tests -- core-chat-api.test.js`.

### Task 5: Provider conversion matrices

**Files:**
- Modify: `tests/prompt-converters.test.js`
- Reuse: `tests/google-gemma-chat.test.js` and `tests/core-chat-api.test.js` for representative serialized requests through the local mock.

**Interfaces:** Exercise existing conversion functions only: AI21, Cohere, xAI, merged prompts, Claude, Google, and Mistral, plus OpenRouter media/signature transformations where they are part of a serialized request shape.

- [ ] For each provider-facing converter family, add table-driven representative supported message variants not already covered: role transitions, optional names/system content, empty or multipart content, and tool-call/result or media shapes where supported by that converter.
- [ ] Assert stable serialized fields and ordering; do not invent unsupported shapes or duplicate unrelated budget/caching tests.
- [ ] Keep endpoint assertions on the existing local mock and confirm no external request is made.
- [ ] Run focused prompt-converter, core-chat API, and provider mock tests.

### Task 6: Defect handling, verification, and one commit

**Files:**
- Tests from Tasks 1–5; directly related existing production files only if a failing assertion proves a defect; this plan document.

- [ ] If a test reveals a directly related defect, implement the smallest fix within existing prompt, macro, world-info, chat, or provider modules and add a regression assertion. Pause if the fix requires a public contract redesign, new subsystem, or unrelated behavior change.
- [ ] Run focused tests, full Jest, relevant Playwright files, both TypeScript checks, root ESLint, and `git diff --check`.
- [ ] Review the full diff for cleanup, scope, and credential-free local testing.
- [ ] Stage all Task 3.3 changes and create exactly one local commit.
