// @ts-check

/**
 * @typedef {object} CharacterBookEntryExtensions
 * @property {number} [position]
 * @property {boolean} [exclude_recursion]
 * @property {boolean} [prevent_recursion]
 * @property {boolean} [delay_until_recursion]
 * @property {number} [display_index]
 * @property {number} [probability]
 * @property {boolean} [useProbability]
 * @property {number} [depth]
 * @property {number} [selectiveLogic]
 * @property {string} [outlet_name]
 * @property {string} [group]
 * @property {boolean} [group_override]
 * @property {number} [group_weight]
 * @property {number | null} [scan_depth]
 * @property {boolean | null} [case_sensitive]
 * @property {boolean | null} [match_whole_words]
 * @property {boolean | null} [use_group_scoring]
 * @property {string} [automation_id]
 * @property {number} [role]
 * @property {boolean} [vectorized]
 * @property {unknown} [sticky]
 * @property {unknown} [cooldown]
 * @property {unknown} [delay]
 * @property {boolean} [match_persona_description]
 * @property {boolean} [match_character_description]
 * @property {boolean} [match_character_personality]
 * @property {boolean} [match_character_depth_prompt]
 * @property {boolean} [match_scenario]
 * @property {boolean} [match_creator_notes]
 * @property {unknown[]} [triggers]
 * @property {boolean} [ignore_budget]
 */

/**
 * @typedef {object} CharacterBookEntry
 * @property {number} [id]
 * @property {string[]} [keys]
 * @property {string[]} [secondary_keys]
 * @property {string} [comment]
 * @property {string} [content]
 * @property {boolean} [constant]
 * @property {boolean} [selective]
 * @property {number} [insertion_order]
 * @property {string} [position]
 * @property {boolean} [enabled]
 * @property {CharacterBookEntryExtensions} [extensions]
 */

/**
 * @typedef {object} CharacterBook
 * @property {CharacterBookEntry[]} entries
 */

/**
 * @typedef {object} CharacterBookConversionDependencies
 * @property {Record<string, unknown>} entryTemplate Default world-info entry fields
 * @property {{ before: number, after: number }} positions World-info insertion positions
 * @property {number} andAnyLogic Default selective logic
 * @property {number} defaultDepth Default recursion depth
 * @property {number} defaultWeight Default group weight
 * @property {number} systemRole Default prompt role
 */

/**
 * Convert a character-book object to the world-info data model.
 * @param {CharacterBook} characterBook Character-book data
 * @param {CharacterBookConversionDependencies} dependencies Existing world-info defaults
 * @returns {{ entries: Record<string, Record<string, unknown>>, originalData: CharacterBook }} Converted world-info data
 */
export function convertCharacterBookData(characterBook, { entryTemplate, positions, andAnyLogic, defaultDepth, defaultWeight, systemRole }) {
    /** @type {{ entries: Record<string, Record<string, unknown>>, originalData: CharacterBook }} */
    const result = { entries: {}, originalData: characterBook };

    characterBook.entries.forEach((entry, index) => {
        // Not in the spec, but this is needed to find the entry in the original data
        if (entry.id === undefined) {
            entry.id = index;
        }

        result.entries[entry.id] = {
            ...entryTemplate,
            uid: entry.id,
            key: entry.keys,
            keysecondary: entry.secondary_keys || [],
            comment: entry.comment || '',
            content: entry.content,
            constant: entry.constant || false,
            selective: entry.selective || false,
            order: entry.insertion_order,
            position: entry.extensions?.position ?? (entry.position === 'before_char' ? positions.before : positions.after),
            excludeRecursion: entry.extensions?.exclude_recursion ?? false,
            preventRecursion: entry.extensions?.prevent_recursion ?? false,
            delayUntilRecursion: entry.extensions?.delay_until_recursion ?? false,
            disable: !entry.enabled,
            addMemo: !!entry.comment,
            displayIndex: entry.extensions?.display_index ?? index,
            probability: entry.extensions?.probability ?? 100,
            useProbability: entry.extensions?.useProbability ?? true,
            depth: entry.extensions?.depth ?? defaultDepth,
            selectiveLogic: entry.extensions?.selectiveLogic ?? andAnyLogic,
            outletName: entry.extensions?.outlet_name ?? '',
            group: entry.extensions?.group ?? '',
            groupOverride: entry.extensions?.group_override ?? false,
            groupWeight: entry.extensions?.group_weight ?? defaultWeight,
            scanDepth: entry.extensions?.scan_depth ?? null,
            caseSensitive: entry.extensions?.case_sensitive ?? null,
            matchWholeWords: entry.extensions?.match_whole_words ?? null,
            useGroupScoring: entry.extensions?.use_group_scoring ?? null,
            automationId: entry.extensions?.automation_id ?? '',
            role: entry.extensions?.role ?? systemRole,
            vectorized: entry.extensions?.vectorized ?? false,
            sticky: entry.extensions?.sticky ?? null,
            cooldown: entry.extensions?.cooldown ?? null,
            delay: entry.extensions?.delay ?? null,
            matchPersonaDescription: entry.extensions?.match_persona_description ?? false,
            matchCharacterDescription: entry.extensions?.match_character_description ?? false,
            matchCharacterPersonality: entry.extensions?.match_character_personality ?? false,
            matchCharacterDepthPrompt: entry.extensions?.match_character_depth_prompt ?? false,
            matchScenario: entry.extensions?.match_scenario ?? false,
            matchCreatorNotes: entry.extensions?.match_creator_notes ?? false,
            extensions: entry.extensions ?? {},
            triggers: entry.extensions?.triggers || [],
            ignoreBudget: entry.extensions?.ignore_budget ?? false,
        };
    });

    return result;
}
