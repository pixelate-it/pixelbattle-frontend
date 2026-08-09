/**
 * The actions a key can be bound to.
 *
 * **Append only.** The numbers are the persisted format: a player's binds are
 * stored under them (see `normalizeAliases`), so renumbering hands somebody
 * else's key to an action they never chose.
 */
export enum KeyEventType {
    PUT_PIXEL = 1,
    COLOR_PICK,
    PROFILE_PICK,
    TOGGLE_OVERLAYS,
    TOGGLE_SNAPSHOT,
    TOGGLE_LOCK,
    DISABLE_SNAPSHOT,
    TOGGLE_HEATMAP,
    COPY_LINK,
    NEXT_OVERLAY,
    TOGGLE_OVERLAY_VISIBLE,
    CENTER_ON_OVERLAY,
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
    [KeyEventType.DISABLE_SNAPSHOT]: "Отключить снимок холста",
    [KeyEventType.TOGGLE_HEATMAP]: "Включить/выключить тепловую карту",
    [KeyEventType.COPY_LINK]: "Скопировать ссылку на пиксель",
    [KeyEventType.NEXT_OVERLAY]: "Следующий трафарет",
    [KeyEventType.TOGGLE_OVERLAY_VISIBLE]: "Показать/скрыть трафареты",
    [KeyEventType.CENTER_ON_OVERLAY]: "Камеру на текущий трафарет",
};

export const keyElementToUiNameKeys = Object.keys(keyElementToUiName);
