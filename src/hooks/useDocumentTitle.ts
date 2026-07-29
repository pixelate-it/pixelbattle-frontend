import { useEffect } from "preact/hooks";

/** Whatever index.html shipped with - restored when nothing overrides it. */
const BASE_TITLE = document.title;

/**
 * Sets the tab title while a view is mounted, restoring it on unmount.
 *
 * The app is a single page, so without this every route - a profile, a tag -
 * shares the one static title from index.html, and a tab or a bookmark says
 * nothing about what is actually open.
 *
 * @param title the page's own title, or null to keep the default.
 */
export function useDocumentTitle(title: string | null) {
    useEffect(() => {
        if (!title) return;

        document.title = `${title} — ${BASE_TITLE}`;

        /* Restores the base rather than the previous title: two of these
         * overlapping would otherwise leave whichever unmounted last in
         * charge, which is not necessarily the one still on screen. */
        return () => {
            document.title = BASE_TITLE;
        };
    }, [title]);
}
