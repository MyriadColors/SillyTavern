interface ExampleMessage {
    role: 'system';
    content: string;
    name: 'example_user' | 'example_assistant';
}

interface ExampleParserDependencies {
    userName: string;
    characterName: string;
    groupNames: string[];
    isGroupChat: boolean;
    appendNamesForGroup?: boolean;
}

/**
 * Parse example dialogue into completion messages.
 * @param messageExampleString Example dialogue
 * @param dependencies Speaker names and group context
 * @returns Parsed messages
 */
export function parseExampleMessages(
    messageExampleString: string,
    { userName, characterName, groupNames, isGroupChat, appendNamesForGroup = true }: ExampleParserDependencies,
): ExampleMessage[] {
    const groupBotNames = groupNames.map(name => `${name}:`);

    const result: ExampleMessage[] = [];
    const lines = messageExampleString.split('\n');
    let currentMessageLines: string[] = [];
    let inUserMessage = false;
    let inBotMessage = false;
    let botName = characterName;

    function addMessage(name: string, systemName: ExampleMessage['name']): void {
        let parsedMessage = currentMessageLines.join('\n').replace(name + ':', '').trim();

        if (appendNamesForGroup && isGroupChat && ['example_user', 'example_assistant'].includes(systemName)) {
            parsedMessage = `${name}: ${parsedMessage}`;
        }

        result.push({ role: 'system', content: parsedMessage, name: systemName });
        currentMessageLines = [];
    }

    // Skip the first line because it introduces the example dialogue.
    for (let index = 1; index < lines.length; index++) {
        const currentLine = lines[index];

        if (currentLine.startsWith(userName + ':')) {
            inUserMessage = true;
            if (inBotMessage) {
                addMessage(botName, 'example_assistant');
            }
            inBotMessage = false;
        } else if (currentLine.startsWith(characterName + ':') || groupBotNames.some(name => currentLine.startsWith(name))) {
            if (!currentLine.startsWith(characterName + ':') && groupBotNames.length) {
                botName = currentLine.split(':')[0];
            }

            inBotMessage = true;
            if (inUserMessage) {
                addMessage(userName, 'example_user');
            }
            inUserMessage = false;
        }

        currentMessageLines.push(currentLine);
    }

    if (inUserMessage) {
        addMessage(userName, 'example_user');
    } else if (inBotMessage) {
        addMessage(botName, 'example_assistant');
    }

    return result;
}
