import type { NotificationInfo } from "@stores";
import { ErrorCode } from "@proto";

type NotificationMap = {
    [key: string]: Omit<NotificationInfo, "id" | "type">;
};

export const ServerNotificationMap: NotificationMap = {
    UserCooldown: {
        title: "Кулдаун активен (С)",
        message: "Подождите пару секунд"
    },
    RateLimit: {
        title: "Рейт лимит (С)",
        message: "Подождите пару секунд"
    },
    TokenBanned: {
        title: "Аккаунт забанен (С)",
        message: "Ваш аккаунт забанен"
    },
    NotAuthorized: {
        title: "Необходимо авторизоваться (С)",
        message: "Вероятно, ваш токен истёк"
    }
};

export const ConnectionNotificationMap: NotificationMap = {
    [ErrorCode.USER_COOLDOWN]: {
        title: "Кулдаун активен (С)",
        message: "Подождите пару секунд"
    },
    [ErrorCode.USER_NOT_FOUND]: {
        title: "Необходимо авторизоваться (С)",
        message: "Вы не вошли в дискорд аккаунт"
    }
};

export const ClientNotificationMap: NotificationMap = {
    Banned: {
        title: "Аккаунт забанен",
        message: "Ваш аккаунт забанен"
    },
    Cooldown: {
        title: "Подождите пару секунд",
        message: "Кулдаун активен"
    },
    "Not logged": {
        title: "Необходимо авторизоваться",
        message: "Вы не вошли в дискорд аккаунт"
    },
    "Game ended": {
        title: "Ждите новой игры",
        message: "Игра окончена"
    },
    NoConnection: {
        title: "Нет подключения",
        message: "Попробуйте перезагрузить страницу"
    },
    RateLimited: {
        title: "Временная блокировка",
        message: "Слишком много запросов, подождите немного"
    },
    SnapshotSuccess: {
        title: "Снимок холста",
        message: "Снимок сохранено в буфер обмена"
    },
    SnapshotFailed: {
        title: "Снимок холста",
        message: "Ваш браузер не поддерживает работу c буфером обмена"
    },
    SnapshotNegativeScale: {
        title: "Снимок холста",
        message: "Указан множитель меньше нуля или равный нулю"
    },
    SnapshotAvatarWrongShape: {
        title: "Аватар должен быть квадратом",
        message: "Ну а как иначе-то?"
    },
    SnapshotAvatarSuccess: {
        title: "Снимок холста",
        message: "Аватар успешно установлен"
    },
    KeyboardSettingsRepeat: {
        title: "Кнопка уже зарегистрирована",
        message: "Кнопка уже зарегистрирована"
    }
};
