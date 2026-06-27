import type { KeyEventType } from "@utils";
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
                {keyboard.keyAliases[keyType] ??
                    (keyboard.mode === "bind-select" &&
                    keyboard.bindSelectKey === keyType
                        ? "Нажмите кнопку"
                        : "Не назначена")}
            </Button>
        </>
    );
};
