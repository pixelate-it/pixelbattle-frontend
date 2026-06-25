import { KeyEventType } from "./utils/events/types";

export const keyElementToUiName: Record<KeyEventType, string> = {
    [KeyEventType.POINTER_LEFT]: "Курсор влево",
    [KeyEventType.POINTER_RIGHT]: "Курсор вправо",
    [KeyEventType.POINTER_UP]: "Курсор вверх",
    [KeyEventType.POINTER_DOWN]: "Курсор вниз",
    [KeyEventType.COLOR_PICK]: "Активировать пипетку",
    [KeyEventType.PUT_PIXEL]: "Поставить пиксель",
    [KeyEventType.TOGGLE_OVERLAYS]: "Следующий режим трафаретов",
    [KeyEventType.TOGGLE_SNAPSHOT]: "Начать/Закончить снимок холста"
};

export const keyElementToUiNameKeys = Object.keys(keyElementToUiName);
