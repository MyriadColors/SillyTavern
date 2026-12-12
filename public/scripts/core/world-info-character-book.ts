interface CharacterBookEntryExtensions {
    position?: number;
    exclude_recursion?: boolean;
    prevent_recursion?: boolean;
    delay_until_recursion?: boolean;
    display_index?: number;
    probability?: number;
    useProbability?: boolean;
    depth?: number;
    selectiveLogic?: number;
    outlet_name?: string;
    group?: string;
    group_override?: boolean;
    group_weight?: number;
    scan_depth?: number | null;
    case_sensitive?: boolean | null;
    match_whole_words?: boolean | null;
    use_group_scoring?: boolean | null;
    automation_id?: string;
    role?: number;
    vectorized?: boolean;
    sticky?: unknown;
    cooldown?: unknown;
    delay?: unknown;
    match_persona_description?: boolean;
    match_character_description?: boolean;
    match_character_personality?: boolean;
    match_character_depth_prompt?: boolean;
    match_scenario?: boolean;
    match_creator_notes?: boolean;
    triggers?: unknown[];
    ignore_budget?: boolean;
}

interface CharacterBookEntry {
    id?: number;
    keys?: string[];
    secondary_keys?: string[];
    comment?: string;
    content?: string;
    constant?: boolean;
    selective?: boolean;
    insertion_order?: number;
    position?: string;
    enabled?: boolean;
    extensions?: CharacterBookEntryExtensions;
}

interface CharacterBook {
    entries: CharacterBookEntry[];
}

interface CharacterBookConversionDependencies {
    entryTemplate: Record<string, unknown>;
    positions: { before: number; after: number };
    andAnyLogic: number;
    defaultDepth: number;
    defaultWeight: number;
    systemRole: number;
}

interface CharacterBookConversionResult {
    entries: Record<string, Record<string, unknown>>;
    originalData: CharacterBook;
}

/**
 * Convert a character-book object to the world-info data model.
 * @param characterBook Character-book data
 * @param dependencies Existing world-info defaults
 * @returns Converted world-info data
 */
export function convertCharacterBookData(
    characterBook: CharacterBook,
    { entryTemplate, positions, andAnyLogic, defaultDepth, defaultWeight, systemRole }: CharacterBookConversionDependencies,
): CharacterBookConversionResult {
    const result: CharacterBookConversionResult = { entries: {}, originalData: characterBook };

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
