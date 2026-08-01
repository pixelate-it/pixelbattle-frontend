import { useEffect } from "preact/hooks";
import { useRoute, useLocation } from "preact-iso/router";
import { Place, Workspace, ProfileView, TagView } from "@components";
import { usePlaceStore, useModalStore } from "@stores";
import { AppFetch } from "@classes";
import { bus } from "@utils/events";

export function Home() {
    useEffect(() => {
        usePlaceStore.getState().fetchImage();
    }, []);

    const { params } = useRoute();
    const { route: navigate } = useLocation();

    /* /users/:id and /tags/:tagId both render Home and open a modal over the
     * canvas. They share one effect because they share the single modal slot -
     * two effects would race to open and close it against each other. */
    const userId = params.id;
    const tagId = params.tagId;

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
            modal.open("Тег", <TagView tag={AppFetch.tag(tagId)} />);
        } else {
            modal.open(
                "Профиль",
                <ProfileView profile={AppFetch.userProfile(userId!)} />,
            );
        }

        // Any way the modal closes (Escape, background click, an in-modal
        // button) funnels through modal.close() - replace (not push) back to
        // "/" so the URL doesn't grow a dead-end forward-navigable entry.
        const unsubscribe = useModalStore.subscribe((state) => {
            if (state.modal === null) navigate("/", true);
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
