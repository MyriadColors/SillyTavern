interface MessageSoundOptions {
    soundEnabled: boolean;
    playWhenUnfocused: boolean;
    browserHasFocus: boolean;
    force?: boolean;
}

/**
 * Determine whether message sound playback is allowed by settings.
 * @param options Sound settings and current browser focus
 * @returns Whether the sound should play
 */
export function shouldPlayMessageSound({ soundEnabled, playWhenUnfocused, browserHasFocus, force = false }: MessageSoundOptions): boolean {
    if (!soundEnabled && !force) {
        return false;
    }

    if (playWhenUnfocused && browserHasFocus && !force) {
        return false;
    }

    return true;
}
