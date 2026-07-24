import { useEffect } from "preact/hooks";
import { useRoute, useLocation } from "preact-iso/router";
import { Place, Workspace, ProfileView } from "@components";
import { usePlaceStore, useModalStore } from "@stores";
import { AppFetch } from "@classes";

export function Home() {
    useEffect(() => {
        usePlaceStore.getState().fetchImage();
    }, []);

    const { params } = useRoute();
    const { route: navigate } = useLocation();

    useEffect(() => {
        if (!params.id) return;

        useModalStore.getState().open(
            "Профиль",
            <ProfileView profile={AppFetch.userProfile(params.id)} />
        );

        // Any way the modal closes (Escape, background click, an in-modal
        // button) funnels through modal.close() - replace (not push) back to
        // "/" so the URL doesn't grow a dead-end forward-navigable entry.
        const unsubscribe = useModalStore.subscribe((state) => {
            if (state.modal === null) navigate("/", true);
        });

        return () => {
            unsubscribe();
            // Route moved away from /users/:id some other way (back/forward
            // nav) while the profile modal was still showing - close it so
            // modal state and URL don't disagree.
            if (useModalStore.getState().modal !== null) {
                useModalStore.getState().close();
            }
        };
    }, [params.id]);

    return (
        <>
            <Place />
            <Workspace />
        </>
    );
}
