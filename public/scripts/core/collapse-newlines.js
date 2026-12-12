// @ts-check

/**
 * Replaces consecutive line-feed characters with a single line feed.
 * @param {string} value String to be processed
 * @returns {string} String with repeated line feeds collapsed
 */
export function collapseNewlines(value) {
    let output = '';
    let previousWasLineFeed = false;

    for (const character of value) {
        if (character === '\n') {
            if (!previousWasLineFeed) {
                output += character;
            }
            previousWasLineFeed = true;
        } else {
            output += character;
            previousWasLineFeed = false;
        }
    }

    return output;
}
