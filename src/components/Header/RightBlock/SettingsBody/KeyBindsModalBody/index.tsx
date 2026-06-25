import { KeyEventType } from "@utils/events/types";
import {
    keyElementToUiName,
    keyElementToUiNameKeys
} from "../../../../../values";
import styles from "./index.module.css";
import { SelectKeyButton } from "../../../../General/SelectKeyButton";

export const KeyBindsModalBody = () => {
    return (
        <div className={styles.keysList}>
            {keyElementToUiNameKeys.map((value) => {
                const keyBindName =
                    keyElementToUiName[value as any as KeyEventType];

                return (
                    <div className={styles.line}>
                        <h1>{keyBindName}</h1>
                        <SelectKeyButton
                            keyType={
                                KeyEventType[
                                    Number(value)
                                ] as any as KeyEventType
                            }
                        />
                    </div>
                );
            })}
        </div>
    );
};
