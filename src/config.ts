import { AppColor } from "@classes";
import { KeyEventType } from "@utils";

export const config = {
    defaults: {
        colors: {
            background: new AppColor("#282828"),
            palette: {
                colors: [
                    new AppColor("#ff0000"),
                    new AppColor("#00ff00"),
                    new AppColor("#0000ff"),
                    new AppColor("#000000"),
                    new AppColor("#ffffff")
                ],
                selected: new AppColor("#ffffff") // Default selected color
            }
        },
        settings: {
            snow: true
        },
        keyBinds: {
            map: {
                [KeyEventType.VIEWPORT_LEFT]: "ArrowLeft",
                [KeyEventType.VIEWPORT_RIGHT]: "ArrowLeft",
                [KeyEventType.VIEWPORT_UP]: "ArrowLeft",
                [KeyEventType.VIEWPORT_DOWN]: "ArrowLeft",
                [KeyEventType.COLOR_PICK]: "KeyP",
                [KeyEventType.PUT_PIXEL]: "KeyE",
                [KeyEventType.TOGGLE_OVERLAYS]: "KeyO",
                [KeyEventType.TOGGLE_SNAPSHOT]: "KeyS"
            },
            enableByDefault: false
        }
    },
    time: {
        update: {
            //tags: 30000,
            info: 30000
        },
        shake: 200,
        notificationRemoved: 2500,
        pixelInfo: 500
    },
    ws: {
        reconnectAttempts: 10,
        reconnect: 2500
    },
    cooldown: {
        buffer: 50,
        staff: 50
    },
    shakeAmount: 0.1,
    zoom: {
        defaultLevel: 0.25,
        maxLevel: 3,
        minLevelPx: 5
    },
    hover: {
        outlineSize: 0.1,
        scale: 1.2
    },
    url: {
        api: new URL(import.meta.env.VITE_BACKEND as string)
    },
    snow: {
        size: 2,
        amount: 100
    },
    snapshot: {
        cornerSize: window.innerWidth <= 768 ? 3 : 1
    },
    overlay: {
        defaultOpacity: 60
    },
    media: {
        youtube: [
            "https://youtube.pixelbattle.fun",
            "YouTube канал Pixelate It!"
        ],
        discord: [
            "https://discord.pixelbattle.fun",
            "Discord-сервер Pixelate It!"
        ],
        github: ["https://github.pixelbattle.fun", "GitHub Pixelate It!"],
        help: ["https://help.pixelbattle.fun", "Страница помощи"]
    }
};
