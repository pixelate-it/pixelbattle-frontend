import { Coordinates } from "./Coordinates";
import { Info } from "./Info";
import { useCoordinatesStore } from "@stores";

export const PixelInfo = () => {
    const coordinates = useCoordinatesStore((state) => state.coordinates);
    const info = useCoordinatesStore((state) => state.info);

    return (
        <>
            <Coordinates coordinates={coordinates} empty={!info} />
            <Info info={info} />
        </>
    );
};
