import { useEffect } from "preact/hooks";
import { useRoute, useLocation } from "preact-iso/router";
import { Place, Workspace, ProfileView, TagView } from "@components";
import { usePlaceStore, useModalStore } from "@stores";
import { AppFetch } from "@classes";
import { isModalEntry } from "@utils";
import { bus } from "@utils/events";

export function Home() {
    useEffect(() => {
        usePlaceStore.getState().fetchImage();
    }, []);

    const { params } = useRoute();
    const { route: navigate, path } = useLocation();

    /* /users/:id and /tags/:id both render Home and open a modal over the
     * canvas. They share one effect because they share the single modal slot -
     * two effects would race to open and close it against each other.
     *
     * Both routes name their param :id (see index.tsx), so the two can no
     * longer be told apart by which one is set - params.id is always the
     * same value regardless of which route matched. The path prefix is what
     * actually says which one this is. */
    const isTag = path.startsWith("/tags/");
    const userId = isTag ? undefined : params.id;
    const tagId = isTag ? params.id : undefined;

    /* A navigation writes a whole new URL and takes the camera's `?x=&y=&zoom=`
     * with it: opening a profile dropped them, and closing it replaced the URL
     * again and dropped whatever was left, so a player who arrived on a shared
     * link came back to a bare address describing nothing. The camera hangs
     * them back on - see PlaceApp.watchCamera. */
    useEffect(() => {
        bus.emit("place:sync_url");
    }, [userId, tagId]);

    useEffect(() => {
        if (!userId && !tagId) return;

        const modal = useModalStore.getState();

        if (tagId) {
            modal.open("zones.tag", <TagView tag={AppFetch.tag(tagId)} />);
        } else {
            modal.open(
                "header.profile",
                <ProfileView profile={AppFetch.userProfile(userId!)} />,
            );
        }

        // Any way the modal closes (Escape, background click, an in-modal
        // button) funnels through modal.close().
        const unsubscribe = useModalStore.subscribe((state) => {
            if (state.modal !== null) return;

            /* Off the stack rather than over the top of it, when this view is
             * sitting on an entry we pushed ourselves to show it.
             *
             * Replacing left the entry behind wearing the canvas URL, and the
             * eyedropper's profile pick goes through here: a session of tapping
             * pixels to see who painted them filled the browser's history with
             * dozens of "Pixel Battle - ?x=&y=&zoom=" entries, one per tap,
             * that the back button then had to be walked all the way through.
             *
             * Falls back to replacing when the entry is not ours - a pasted
             * /users/:id link, or a reload on one - because there is nothing
             * behind it to go back to but the page the visitor came from. */
            if (isModalEntry()) history.back();
            else navigate("/", true);
        });

        return () => {
            unsubscribe();
            /* Route moved away some other way (back/forward nav) while the
             * modal was still showing - close it so modal state and URL don't
             * disagree. Skipped when the modal has already been replaced by
             * another one, which is what a tag -> owner profile jump does. */
            if (useModalStore.getState().modal !== null) {
                useModalStore.getState().close();
            }
        };
    }, [userId, tagId]);

    return (
        <>
            <Place />
            <Workspace />
        </>
    );
}
