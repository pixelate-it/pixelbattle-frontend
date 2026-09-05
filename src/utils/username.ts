export const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]+$/;

/* Mirrors the JSON schema on the backend's PATCH /users/:id (see its
 * src/modules/users/username.ts). The server is what actually enforces this;
 * checking here only saves the user a round trip to find out. */
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 16;

/**
 * Returns why `value` can't be used as a username, or null if it can. The
 * reason is a Russian source string, ready to pass through `t()`.
 */
export function validateUsername(value: string): string | null {
    if (value.length < USERNAME_MIN_LENGTH) {
        return "profile.at_least_3_characters";
    }

    if (value.length > USERNAME_MAX_LENGTH) {
        return "profile.at_most_16_characters";
    }

    if (!USERNAME_PATTERN.test(value)) {
        return "profile.latin_letters_digits_dot_dash_and_underscore_only";
    }

    return null;
}
