// @ts-check

/**
 * @typedef {object} SettingsSearchDependencies
 * @property {Document} document Browser document
 * @property {typeof Node} nodeTypes Browser node type constants
 */

/**
 * Search for settings that match the search string and highlight them.
 * @param {Document} document Browser document
 * @param {typeof Node} nodeTypes Browser node type constants
 */
function searchSettings(document, nodeTypes) {
    removeHighlighting(document); // Remove previous highlights
    /** @type {HTMLTextAreaElement | null} */
    const searchInput = document.querySelector('textarea#settingsSearch');
    const searchString = String(searchInput?.value);
    const searchableText = document.querySelector('#user-settings-block-content'); // Get the HTML block
    if (searchString.trim() !== '' && searchableText) {
        highlightMatchingElements(searchableText, searchString, nodeTypes); // Highlight matching elements
    }
}

/**
 * Check if the element is a child of a header element
 * @param {Node} element Settings block HTML element
 * @returns {boolean} True if the element is a child of a header element, false otherwise
 */
function isParentHeader(element) {
    return Boolean(element.parentElement?.closest('h4, h3'));
}

/**
 * Recursively highlight elements that match the search string
 * @param {Node} element Settings block HTML element
 * @param {string} searchString Search string
 * @param {typeof Node} nodeTypes Browser node type constants
 */
function highlightMatchingElements(element, searchString, nodeTypes) {
    element.childNodes.forEach(child => {
        const isTextNode = child.nodeType === nodeTypes.TEXT_NODE;
        const isElementNode = child.nodeType === nodeTypes.ELEMENT_NODE;
        const elementText = child.nodeValue;

        if (isTextNode && elementText !== null && elementText.trim() !== '' && !isParentHeader(child)) {
            const parentElement = child.parentElement;

            if (parentElement && elementText.toLowerCase().includes(searchString.toLowerCase())) {
                parentElement.classList.add('highlighted'); // Add CSS class to highlight matched elements
            }
        } else if (isElementNode && child.nodeName !== 'H4') {
            highlightMatchingElements(child, searchString, nodeTypes);
        }
    });
}

/**
 * Remove highlighting from previously highlighted elements.
 * @param {Document} document Browser document
 */
function removeHighlighting(document) {
    document.querySelectorAll('.highlighted').forEach(element => element.classList.remove('highlighted')); // Remove CSS class from previously highlighted elements
}

/**
 * Initialize settings search behavior.
 * @param {SettingsSearchDependencies} dependencies Browser APIs used by this module
 */
export function initSettingsSearch({ document, nodeTypes }) {
    const searchInput = document.querySelector('textarea#settingsSearch');
    if (!searchInput) {
        return;
    }

    const onSearch = () => searchSettings(document, nodeTypes);
    searchInput.addEventListener('input', onSearch);
    searchInput.addEventListener('change', onSearch);
}
