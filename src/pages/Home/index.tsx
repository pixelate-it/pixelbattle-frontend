import { useEffect } from "preact/hooks";
import { Place, Workspace } from "@components";
import { usePlaceStore } from "@stores";

export function Home() {
    useEffect(() => {
        const skipPreload = window.history.state?.skipPreload === true;
        usePlaceStore.getState().fetchImage(skipPreload);

        if (skipPreload) {
            window.history.replaceState(
                { ...window.history.state, skipPreload: false },
                ""
            );
        }
    }, []);

    return (
        <>
            <Place />
            <Workspace />
        </>
    );
}
