/**
 * Replaces consecutive line-feed characters with a single line feed.
 * @param value String to be processed
 * @returns String with repeated line feeds collapsed
 */
export function collapseNewlines(value: string): string {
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
