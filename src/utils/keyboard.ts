export enum KeyEventType {
    VIEWPORT_LEFT = 1,
    VIEWPORT_RIGHT,
    VIEWPORT_UP,
    VIEWPORT_DOWN,
    COLOR_PICK,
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
    [KeyEventType.VIEWPORT_LEFT]: "Холст влево",
    [KeyEventType.VIEWPORT_RIGHT]: "Холст вправо",
    [KeyEventType.VIEWPORT_UP]: "Холст вверх",
    [KeyEventType.VIEWPORT_DOWN]: "Холст вниз",
    [KeyEventType.COLOR_PICK]: "Активировать пипетку",
    [KeyEventType.PUT_PIXEL]: "Поставить пиксель",
    [KeyEventType.TOGGLE_OVERLAYS]: "Следующий режим трафаретов",
    [KeyEventType.TOGGLE_SNAPSHOT]: "Начать/Закончить снимок холста"
};

export const keyElementToUiNameKeys = Object.keys(keyElementToUiName);
