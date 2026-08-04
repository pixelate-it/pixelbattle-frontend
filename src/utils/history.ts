/**
 * The history entries this app pushes only to put a modal over the canvas.
 *
 * `/users/:id` and `/tags/:id` render the canvas with a dialog on top of it, so
 * opening one is a push and closing it should take that push back off the
 * stack. Replacing it instead - which is what used to happen - left an entry
 * behind wearing the canvas URL, and the eyedropper's profile pick goes through
 * the same path: a session of tapping pixels to see who painted them filled the
 * browser's history with one "?x=&y=&zoom=" entry per tap.
 *
 * Kept here, free of side effects, so both the writer (`bootstrap/ui.events`,
 * which registers bus handlers on import) and the reader (`pages/Home`) can
 * have it without one pulling the other in.
 */
export const MODAL_ENTRY = { modalEntry: true } as const;

/**
 * Whether the entry currently on top is one of ours.
 *
 * Anything that rewrites the URL of an entry that may be marked has to carry
 * `history.state` through rather than pass `null` - see `PlaceApp`'s camera
 * writer and the time-travel store's, both of which run while such a modal is
 * open.
 */
export function isModalEntry(): boolean {
    if (typeof window === "undefined") return false;

    return (
        (window.history.state as { modalEntry?: boolean } | null)
            ?.modalEntry === true
    );
}
