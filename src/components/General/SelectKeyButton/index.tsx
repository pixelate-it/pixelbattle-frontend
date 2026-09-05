import type { KeyEventType } from "@utils";
import { Button } from "../Button";
import { useKeyboardStore } from "@stores";
import { useTranslation } from "@hooks";

interface Props {
    keyType: KeyEventType;
}

export const SelectKeyButton = ({ keyType }: Props) => {
    const keyboard = useKeyboardStore();
    const { t } = useTranslation();

    const getLabel = () => {
        if (
            keyboard.mode === "bind-select" &&
            keyboard.bindSelectKey === keyType
        )
            return t("hotkeys.reset");
        if (keyboard.keyAliases[keyType]) return keyboard.keyAliases[keyType];
        else return t("hotkeys.not_assigned");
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
