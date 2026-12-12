// @ts-check

/**
 * Wrap a single slash-command value in a JSON array.
 * @param {string} value Value supplied to /array-wrap
 * @param {boolean} preserveJsonPrimitiveTypes Whether JSON primitives should retain their types
 * @returns {string} JSON array representation
 */
export function wrapArrayValue(value, preserveJsonPrimitiveTypes = false) {
    if (value === '') {
        return JSON.stringify([]);
    }

    try {
        const parsedValue = JSON.parse(value);

        if (Array.isArray(parsedValue)) {
            return value;
        }

        if (typeof parsedValue === 'object' && parsedValue !== null) {
            return JSON.stringify([parsedValue]);
        }

        const isJsonPrimitive = parsedValue === null || ['string', 'number', 'boolean'].includes(typeof parsedValue);
        if (isJsonPrimitive && preserveJsonPrimitiveTypes) {
            return JSON.stringify([parsedValue]);
        }

        return JSON.stringify([value]);
    } catch {
        return JSON.stringify([value]);
    }
}

/**
 * Unwrap the first value from a slash-command JSON array.
 * @param {string} value Value supplied to /array-unwrap
 * @returns {string} First array item, or the original value when it is not an array
 */
export function unwrapArrayValue(value) {
    try {
        const parsedValue = JSON.parse(value);

        if (Array.isArray(parsedValue)) {
            const unwrappedValue = parsedValue[0] ?? '';

            if (unwrappedValue === null || unwrappedValue === undefined) {
                return '';
            }

            if (typeof unwrappedValue === 'object') {
                return JSON.stringify(unwrappedValue);
            }

            return String(unwrappedValue);
        }

        return value;
    } catch {
        return value;
    }
}
