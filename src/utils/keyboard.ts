export enum KeyEventType {
    COLOR_PICK = 1,
    PUT_PIXEL,
    TOGGLE_OVERLAYS,
    TOGGLE_SNAPSHOT
}

export const KeyEventNames = Object.keys(KeyEventType);
export const KeyEventValues = Object.values(KeyEventType);

export type PlaceKeyEvent = {
    shiftKey: boolean;
    key: KeyEventType;
};

export const keyElementToUiName: Record<KeyEventType, string> = {
    [KeyEventType.COLOR_PICK]: "Активировать пипетку",
    [KeyEventType.PUT_PIXEL]: "Поставить пиксель",
    [KeyEventType.TOGGLE_OVERLAYS]: "Следующий режим трафаретов",
    [KeyEventType.TOGGLE_SNAPSHOT]: "Начать/Закончить снимок холста"
};

export const keyElementToUiNameKeys = Object.keys(keyElementToUiName);
