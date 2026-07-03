export enum KeyEventType {
    PUT_PIXEL = 1,
    COLOR_PICK,
    PROFILE_PICK,
    TOGGLE_OVERLAYS,
    TOGGLE_SNAPSHOT,
    TOGGLE_LOCK,
    DISABLE_SNAPSHOT
}

export const KeyEventNames = Object.keys(KeyEventType);
export const KeyEventValues = Object.values(KeyEventType);

export type PlaceKeyEvent = {
    shiftKey: boolean;
    key: KeyEventType;
};

export const keyElementToUiName: Record<KeyEventType, string> = {
    [KeyEventType.PUT_PIXEL]: "Установить пиксель",
    [KeyEventType.COLOR_PICK]: "Добавить цвет пикселя",
    [KeyEventType.PROFILE_PICK]: "Открыть профиль по пикселю",
    [KeyEventType.TOGGLE_OVERLAYS]: "Следующий режим трафаретов",
    [KeyEventType.TOGGLE_SNAPSHOT]: "Начать/Закончить снимок холста",
    [KeyEventType.TOGGLE_LOCK]: "Закрепить положение холста",
    [KeyEventType.DISABLE_SNAPSHOT]: "Отключить снимок холста"
};

export const keyElementToUiNameKeys = Object.keys(keyElementToUiName);
