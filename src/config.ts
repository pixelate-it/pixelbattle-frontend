import { AppColor } from "@classes/AppColor";
import type { SettingsState } from "@stores";
import { KeyEventType } from "@utils";
import { isTouchDevice } from "@utils/isTouchDevice";
import { UserRole } from "@interfaces";

export const config = {
    roleColors: {
        [UserRole.User]: null,
        [UserRole.RESERVED_1]: null,
        [UserRole.RESERVED_2]: null,
        [UserRole.RESERVED_3]: null,
        [UserRole.Academy]: "#5bc4f5",
        [UserRole.Moderator]: "#f5c842",
        [UserRole.Admin]: "#f55b5b",
    } as Record<UserRole, string | null>,
    defaults: {
        colors: {
            background: new AppColor("#282828"),
            palette: {
                colors: [
                    new AppColor("#ff0000"),
                    new AppColor("#00ff00"),
                    new AppColor("#0000ff"),
                    new AppColor("#000000"),
                    new AppColor("#ffffff"),
                ],
                selected: new AppColor("#ffffff"), // Default selected color
            },
        },
        settings: {
            snow: true,
            cursorMode: "visible" as SettingsState["cursorMode"],
            cooldownPosition: "bottom" as SettingsState["cooldownPosition"],
            longPressPicker: {
                enabled: true,
                durationMs: 250,
            },
            zoomSpeed: 2,
        },
        keyBinds: {
            map: {
                [KeyEventType.PUT_PIXEL]: "",
                [KeyEventType.COLOR_PICK]: "",
                [KeyEventType.PROFILE_PICK]: "",
                [KeyEventType.TOGGLE_OVERLAYS]: "",
                [KeyEventType.TOGGLE_SNAPSHOT]: "",
                [KeyEventType.DISABLE_SNAPSHOT]: "",
                [KeyEventType.TOGGLE_LOCK]: "",
                [KeyEventType.TOGGLE_HEATMAP]: "",
                [KeyEventType.COPY_LINK]: "",
                [KeyEventType.NEXT_OVERLAY]: "",
                [KeyEventType.TOGGLE_OVERLAY_VISIBLE]: "",
                [KeyEventType.CENTER_ON_OVERLAY]: "",
                [KeyEventType.ZOOM_IN]: "",
                [KeyEventType.ZOOM_OUT]: "",
            },
            enableByDefault: false,
        },
        worldSize: {
            x: 200,
            y: 200,
        },
    },
    time: {
        update: {
            // Only ticks while the tags panel is open - see Zones/Side/Tags.
            tags: 30000,
            // Matches the server's heatmap window. Polling faster only gets
            // the same bytes back: the server re-renders when the canvas
            // changes, not on a timer.
            heatmap: 2000,
            // Only while the layer or the panel is showing. Holders move once
            // a minute server-side and the response is cached for 15s, so
            // this is as fresh as polling gets.
            territories: 30000,
            info: 30000,
        },
        shake: 200,
        notificationRemoved: 2500,
        pixelInfo: 500,
        overlayPress: 600,
        // How long a press must be held to count as a long-press - Button's
        // own long-press action and the palette's delete-on-long-press share
        // this, so they can't drift apart the way two independent literals
        // kept "matching" only by comment would.
        longPress: 500,
    },
    ws: {
        // How many retries run on the doubling backoff. Past this the loop
        // keeps going at reconnectMaxDelay rather than stopping - see
        // AppWebSocket.reconnect.
        reconnectAttempts: 10,
        reconnect: 2500,
        reconnectMaxDelay: 30000,
        ackTimeout: 5000,
        // How long a reconnect waits on the token refresh before opening the
        // socket anyway.
        refreshTimeout: 5000,
        /* Shortest gap between two token refreshes issued by the reconnect
         * loop. An access token lasts fifteen minutes, so refreshing before
         * every attempt of an outage that drops the socket repeatedly buys
         * nothing - and /auth/refresh is rate-limited per IP, which is per
         * household rather than per device. Running the budget out returned a
         * 429 the client used to read as the session being over. */
        refreshMinInterval: 60000,
        /* Shortest gap between two attempts to recover an unauthenticated
         * socket (see AppWebSocket's CLIENT_REAUTH path). One attempt per
         * connection is the first bound; this is the one that matters when the
         * refresh keeps succeeding and the socket keeps coming up
         * unauthenticated anyway, where without it every click would buy
         * another reconnect. */
        reauthCooldown: 30000,
    },
    auth: {
        /* How long before an access token dies the page refreshes it by
         * itself, and the floor under the timer that does it.
         *
         * `POST /auth/refresh` answers with the new token's `expiresAt`, which
         * is the only way this page can know it: the cookie is `httpOnly`, so
         * until the server said so the client learnt an expiry the one way
         * left to it - by being refused, refreshing, and retrying. Knowing it
         * turns that into a single request made before anything breaks, on
         * exactly the path that behaves worst: a socket's identity is fixed at
         * the upgrade, so a reconnect that opens with an expired cookie refuses
         * every placement for the rest of that connection's life (see
         * AppWebSocket's reauthorize()).
         *
         * A minute of margin, because the margin has to cover the request
         * itself, a slow network, and however far this machine's clock sits
         * from the server's - the expiry arrives on the server's clock and
         * there is no header this origin is allowed to read to correct for it.
         * It is a margin, not a guarantee: the 401-refresh-retry path stays
         * exactly where it was, as the backstop for a clock too wrong for any
         * margin to save. */
        refreshMargin: 60000,
        minRefreshDelay: 5000,
        /* How long the self-refresh waits after one that failed for a reason
         * that says nothing about the session - a 429, a gateway that blinked.
         * Bounded by the token's own expiry: once it is past, there is nothing
         * left to pre-empt and the 401 path takes it from there. */
        refreshRetryDelay: 30000,
        /* The longest life this client will believe an `expiresAt` implies.
         * Anything longer is a clock disagreeing, not a long-lived token, and
         * scheduling against it would mean never refreshing at all; the expiry
         * is dropped instead and the old time-since-last-refresh rule stands
         * in, which is what an older backend gets anyway. */
        maxTokenTtl: 86400000,
    },
    cooldown: {
        buffer: 50,
    },
    locale: {
        /* How many times a catalog chunk is fetched before the locale is given
         * up on, and the delay before the second try (doubling after that).
         *
         * It is retried at all because the ways this fails are transient: a
         * connection that dropped mid-request, a CDN edge that has not warmed
         * the file yet, a tab that woke up before the network did. What is not
         * transient is the result of giving up on the first refusal - with no
         * catalog, `t()` falls back to the key, and the whole UI reads as raw
         * dot-paths until the page is reloaded. */
        attempts: 3,
        retryDelay: 500,
    },
    longPressPicker: {
        minMs: 100,
        maxMs: 600,
    },
    shakeAmount: 0.1,
    zoom: {
        defaultLevel: 0.25,
        maxLevel: 3,
        minLevelPx: 5,
        /* What the viewport's own clampZoom plugin is given, and the same
         * bounds the keyboard zoom stops at. One source for both: held past the
         * end, the key would otherwise push the scale somewhere the plugin
         * yanks it back from on its next update, which reads as the canvas
         * fighting the key. */
        clamp: {
            minScale: 1,
            maxScale: 50,
        },
        /* Held-key zoom (KeyEventType.ZOOM_IN / ZOOM_OUT).
         *
         * The speed is a *factor per second*, not an addition: zoom is
         * multiplicative, so a constant step is a crawl at 50x and a jump at
         * 1x. At 2 the canvas doubles every second it is held, whichever end of
         * the range it started from. Bounds are what the settings slider
         * offers. */
        keyboard: {
            minSpeed: 1.2,
            maxSpeed: 8,
            step: 0.1,
        },
    },
    camera: {
        /* pixi-viewport's wheel plugin applies a step instantly by default -
         * fine for one deliberate notch, but a trackpad or a fast scroll
         * wheel fires many in a burst and each jump lands before the last
         * one's paint, which is what read as jerky/unpredictable zoom.
         * Spreads each step's zoom change over this many frames instead. */
        wheelSmoothFrames: 5,
        /* How far (screen px) the pointer may drift between down and up and
         * still count as a tap - both for placing a pixel (viewport's own
         * "clicked" event) and for the note button. Below this, movement
         * reads as a drag instead: pixi-viewport's drag plugin itself checks
         * the same threshold before it starts panning at all, so a click
         * that stays under it never moves the camera either.
         *
         * Library default (5) is tuned for a generic pan/zoom widget, not a
         * "click precisely to place a pixel" flow - a fast repeated click
         * (a high-DPI mouse, or a hand that isn't perfectly still) routinely
         * drifts past 5px on its own, which read as a micro-pan and quietly
         * ate the placement instead. Nudged up just enough to absorb that
         * jitter while staying well short of any real drag. Touch needs
         * more of the same headroom again, on top of that, for a tap's own
         * contact-size drift. */
        tapThreshold: {
            mouse: 8,
            touch: 12,
        },
    },
    hover: {
        outlineSize: 0.1,
        scale: 1.2,
    },
    url: {
        api: new URL(import.meta.env.VITE_BACKEND as string),
        /* The socket is served from its own host, so that the realtime
         * transport and the API can be scaled and routed apart.
         *
         * Falling back to the API rather than being required: one build then
         * works against a deployment that has moved the socket and against one
         * that has not, which is what keeps the frontend and the backend from
         * having to be released in the same breath. */
        socket: new URL(
            (import.meta.env.VITE_SOCKET as string | undefined) ??
                (import.meta.env.VITE_BACKEND as string),
        ),
    },
    snow: {
        size: 2,
        amount: 100,
    },
    snapshot: {
        /* Canvas pixels: how big the corner markers are drawn. Bigger under a
         * finger, which is why this cannot also be the selection's minimum
         * size - see minSize.
         *
         * Asked of the input, not of the viewport: how fat a grab handle needs
         * to be is a question about fingertips, and a width breakpoint answers
         * a different one. A tablet in landscape is past 768px and still has
         * nothing but fingers, so it drew the thin mouse-sized marker. */
        cornerSize: isTouchDevice() ? 3 : 1,
        /* Canvas pixels: the smallest side a selection may have, whichever way
         * it was made - dragged out, or resized by an edge.
         *
         * One number for every device on purpose. It used to be `cornerSize *
         * 2`, so the same gesture bottomed out at 2x2 on a desktop and 6x6 on a
         * phone, for no reason a player could see: the markers being fatter
         * under a finger says nothing about how small a region is worth
         * snapshotting. */
        minSize: 4,
        /* Canvas pixels: the smallest square the avatar cropper accepts.
         * Mirrors the backend's own check (users/routes/patch.route.ts) so the
         * refusal arrives before the upload rather than as a 400. */
        avatarMinSize: 8,
        /* And the largest (`MAX_AVATAR_SIZE` there), which was not mirrored:
         * a bigger square went up and came back as an unmapped 400. */
        avatarMaxSize: 512,
        /* Canvas pixels: the largest region a moderator fill may cover -
         * `MAX_FILL_AREA` in the backend's canvas/routes/fill.route.ts. */
        maxFillArea: 4096,
        // Screen pixels: how close to an edge counts as grabbing it rather
        // than dragging the whole selection. Sized for a fingertip, since
        // it is a constant on screen at any zoom.
        grabSize: 14,
    },
    overlay: {
        defaultOpacity: 60,
    },
    media: {
        youtube: [
            "https://youtube.pixelbattle.fun",
            "links.pixelate_it_youtube_channel",
        ],
        discord: [
            "https://discord.pixelbattle.fun",
            "links.pixelate_it_discord_server",
        ],
        github: ["https://github.pixelbattle.fun", "GitHub Pixelate It!"],
        help: [
            import.meta.env.VITE_HELP_URL || "https://help.pixelbattle.fun",
            "links.help_page",
        ],
    },
};
