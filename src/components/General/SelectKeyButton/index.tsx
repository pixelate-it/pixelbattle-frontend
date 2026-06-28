import type { KeyEventType } from "@utils";
import { Button } from "../Button";
import { useKeyboardStore } from "@stores";

interface Props {
    keyType: KeyEventType;
}

export const SelectKeyButton = ({ keyType }: Props) => {
    const keyboard = useKeyboardStore();

    const getLabel = () => {
        if (
            keyboard.mode === "bind-select" &&
            keyboard.bindSelectKey === keyType
        )
            return "Сбросить";
        if (keyboard.keyAliases[keyType]) return keyboard.keyAliases[keyType];
        else return "Не назначена";
    };

    return (
        <>
            <Button
                onClick={() => {
                    keyboard.selectKey(keyType);
                }}
                type={
                    keyboard.mode === "bind-select" &&
                    keyboard.bindSelectKey === keyType
                        ? "danger"
                        : "primary"
                }
            >
                {getLabel()}
            </Button>
        </>
    );
};
