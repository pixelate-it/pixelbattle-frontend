export enum KeyEventType {
    TOGGLE_COLOR_PICK = 1,
    TOGGLE_PROFILE_PICK,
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
    [KeyEventType.TOGGLE_COLOR_PICK]: "Включить/Выключить пипетку",
    [KeyEventType.TOGGLE_PROFILE_PICK]: "Открыть профиль по пикселю",
    [KeyEventType.TOGGLE_OVERLAYS]: "Следующий режим трафаретов",
    [KeyEventType.TOGGLE_SNAPSHOT]: "Начать/Закончить снимок холста"
};

export const keyElementToUiNameKeys = Object.keys(keyElementToUiName);
