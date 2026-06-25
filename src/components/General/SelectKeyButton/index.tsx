import type { KeyEventType } from "@utils/events/types";
import { Button } from "../Button";
import { useKeyboardStore } from "@stores";

interface Props {
    keyType: KeyEventType;
}

export const SelectKeyButton = ({ keyType }: Props) => {
    const keyboard = useKeyboardStore();

    return (
        <>
            <Button
                onClick={() => {
                    keyboard.selectKey(keyType);
                }}
            >
                {keyboard.keyAliases[keyType]}
            </Button>
        </>
    );
};
