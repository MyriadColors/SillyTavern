// @ts-check

/**
 * @typedef {object} MessageSoundOptions
 * @property {boolean} soundEnabled Whether message sounds are enabled
 * @property {boolean} playWhenUnfocused Whether sounds are reserved for unfocused app state
 * @property {boolean} browserHasFocus Whether the browser currently has focus
 * @property {boolean} [force] Whether to override the settings
 */

/**
 * Determine whether message sound playback is allowed by settings.
 * @param {MessageSoundOptions} options Sound settings and current browser focus
 * @returns {boolean} Whether the sound should play
 */
export function shouldPlayMessageSound({ soundEnabled, playWhenUnfocused, browserHasFocus, force = false }) {
    if (!soundEnabled && !force) {
        return false;
    }

    if (playWhenUnfocused && browserHasFocus && !force) {
        return false;
    }

    return true;
}
