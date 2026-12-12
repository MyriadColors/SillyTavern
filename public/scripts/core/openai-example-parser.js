// @ts-check

/**
 * @typedef {object} ExampleMessage
 * @property {'system'} role Message role
 * @property {string} content Message content
 * @property {'example_user' | 'example_assistant'} name Message name
 */

/**
 * @typedef {object} ExampleParserDependencies
 * @property {string} userName User display name
 * @property {string} characterName Character display name
 * @property {string[]} groupNames Character names in the active group
 * @property {boolean} isGroupChat Whether group names should be added to messages
 * @property {boolean} [appendNamesForGroup] Whether to include names in group messages
 */

/**
 * Parse example dialogue into completion messages.
 * @param {string} messageExampleString Example dialogue
 * @param {ExampleParserDependencies} dependencies Speaker names and group context
 * @returns {ExampleMessage[]} Parsed messages
 */
export function parseExampleMessages(messageExampleString, { userName, characterName, groupNames, isGroupChat, appendNamesForGroup = true }) {
    const groupBotNames = groupNames.map(name => `${name}:`);

    /** @type {ExampleMessage[]} */
    const result = [];
    const lines = messageExampleString.split('\n');
    /** @type {string[]} */
    let currentMessageLines = [];
    let inUserMessage = false;
    let inBotMessage = false;
    let botName = characterName;

    /**
     * @param {string} name Speaker name
     * @param {'example_user' | 'example_assistant'} systemName Message name
     */
    function addMessage(name, systemName) {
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
