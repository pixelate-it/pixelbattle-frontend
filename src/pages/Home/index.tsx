import { useEffect } from "preact/hooks";
import { Place, Workspace } from "@components";
import { usePlaceStore } from "@stores";

export function Home() {
    useEffect(() => {
        usePlaceStore.getState().fetchImage();
    }, []);

    return (
        <>
            <Place />
            <Workspace />
        </>
    );
}
