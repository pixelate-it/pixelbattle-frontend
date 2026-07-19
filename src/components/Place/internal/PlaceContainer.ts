import { Viewport } from "pixi-viewport";
import type { DragEvent } from "pixi-viewport/dist/types";
import { Container, Point, FederatedPointerEvent } from "pixi.js";
import { h, type RefObject } from "preact";
import { AppColor, AppFetch, AppWebSocket } from "@classes";
import {
    usePaletteStore,
    useProfileStore,
    useInfoStore,
    usePickerStore,
    useNotificationsStore,
    usePlaceStore,
    useCooldownStore,
    useModalStore,
    useSnapshotStore
} from "@stores";
import {
    ClientNotificationMap,
    KeyEventType,
    type PlaceKeyEvent
} from "@utils";
import { PlacePointer } from "./PlacePointer";
import { PlaceView } from "./PlaceView";
import { PlaceSnapshot } from "./PlaceSnapshot/index";
import { PlaceOverlays } from "./PlaceOverlays";
import { PlaceLongPress } from "./PlaceLongPress";
import { PixelInfoTracker } from "./PixelInfoTracker";
import { pickColorAt } from "./pickColorAt";
import { ProfileView } from "@components";
import { type ProfileInfo } from "@interfaces";
import { bus } from "@utils/events";

type Reason = "Cooldown" | "Not logged" | "Game ended" | "Banned";

export class PlaceContainer extends Container {
    private pointer = new PlacePointer();
    private place = new PlaceView();
    private overlay: PlaceOverlays;
    public snapshot: PlaceSnapshot;

    private longPressPicker: PlaceLongPress;
    private pixelInfoTracker: PixelInfoTracker;

    constructor(
        private viewport: Viewport,
        private canvasRef: RefObject<HTMLCanvasElement>
    ) {
        super();
        this.snapshot = new PlaceSnapshot(viewport);
        this.overlay = new PlaceOverlays(viewport);
        this.longPressPicker = new PlaceLongPress(viewport, this, (point) =>
            this.onWillColorPick(pickColorAt(point))
        );
        this.pixelInfoTracker = new PixelInfoTracker(this.pointer);
        this.setup();
    }

    public onClick(event: DragEvent) {
        if (this.longPressPicker.triggered) {
            this.longPressPicker.consumeTriggered();
            return;
        }

        const ev = event.event as FederatedPointerEvent;
        const position = ev.getLocalPosition(this);
        const placePoint = new Point(
            Math.floor(position.x),
            Math.floor(position.y)
        );
        const image = usePlaceStore.getState().image!;

        const isOutsideOfCanvas =
            placePoint.x < 0 ||
            placePoint.x > image.size.x ||
            placePoint.y < 0 ||
            placePoint.y > image.size.y;
        if (isOutsideOfCanvas) return;

        const color = pickColorAt(placePoint);
        const picker = usePickerStore.getState();
        const snapshotStep = useSnapshotStore.getState().currentStep;

        if (snapshotStep === "first_capture" || snapshotStep === "capturing")
            return;

        if (ev.button === 0) {
            if (picker.isEnabled.profile) {
                this.onWillProfilePick(placePoint);
                return;
            }

            if (picker.isEnabled.color) {
                this.onWillColorPick(color);
                return;
            }
            this.onWillPlace(placePoint);
            return;
        }

        if (ev.button === 2) {
            this.onWillColorPick(color);
        }
    }

    private onKeyDown = ({ key }: PlaceKeyEvent) => {
        if (key === KeyEventType.COLOR_PICK) {
            const color = pickColorAt(
                new Point(
                    Math.floor(this.pointer.position.x),
                    Math.floor(this.pointer.position.y)
                )
            );
            this.onWillColorPick(color);
        }
        if (key === KeyEventType.PROFILE_PICK) {
            const position = new Point(
                Math.floor(this.pointer.position.x),
                Math.floor(this.pointer.position.y)
            );
            this.onWillProfilePick(position);
        }
        if (key === KeyEventType.PUT_PIXEL) {
            const position = new Point(
                Math.floor(this.pointer.position.x),
                Math.floor(this.pointer.position.y)
            );
            this.onWillPlace(position);
        }
    };

    public setup() {
        this.on("cant-place", this.onCantPlace.bind(this));

        this.viewport.on("drag-start", this.onDragStart.bind(this));
        this.viewport.on("drag-end", this.onDragEnd.bind(this));

        this.place.on("will-place", this.onWillPlace.bind(this));
        this.place.on("place", this.onPlace.bind(this));
        this.place.on("will-color-pick", this.onWillColorPick.bind(this));
        this.place.on("hover", this.onHover.bind(this));
        this.place.on("out", this.onOut.bind(this));

        bus.on("place:key_down", this.onKeyDown);

        this.addChild(this.place);
        this.addChild(this.overlay);
        this.addChild(this.snapshot);
        this.addChild(this.pointer);
    }

    public onDragStart(event: DragEvent) {
        if (this.canvasRef.current)
            this.canvasRef.current.style.cursor = "grabbing";
    }

    public onDragEnd(event: DragEvent) {
        if (this.canvasRef.current)
            this.canvasRef.current.style.cursor = "crosshair";

        this.cursor = "default";
    }

    public onCantPlace({ reason }: { reason: Reason }) {
        useNotificationsStore.getState().addNotification({
            ...ClientNotificationMap[reason],
            type: "error"
        });

        this.pointer.startShake();
    }

    public onWillPlace(point: Point) {
        const cooldownStore = useCooldownStore.getState();
        const profileStore = useProfileStore.getState();
        const infoStore = useInfoStore.getState();
        const placeStore = usePlaceStore.getState();
        const paletteStore = usePaletteStore.getState();

        const image = placeStore.image;
        const info = infoStore.info;

        if (cooldownStore.hasCooldown()) {
            return this.emit("cant-place", { reason: "Cooldown" });
        }

        if (!profileStore.isAuthenticated()) {
            return this.emit("cant-place", { reason: "Not logged" });
        }

        if (!info || !image) return;

        if (info.ended) {
            return this.emit("cant-place", { reason: "Game ended" });
        }

        if (profileStore.isBanned()) {
            return this.emit("cant-place", { reason: "Banned" });
        }

        if (AppWebSocket.closed) {
            return this.emit("cant-place", { reason: "NoConnection" });
        }

        const color = image.getPixel(point);

        this.place.setSquare(point, paletteStore.selected);

        AppWebSocket.putPixel(
            point.x + point.y * image.size.x,
            paletteStore.selected
        ).catch(() => {
            this.place.setSquare(point, color);
        });
    }

    public onPlace(point: Point) {
        this.pointer.hover(point);
        // if (ProfileManager.isMod.value) {
        //     return
        // };
        useCooldownStore.getState().start();
    }

    public onHover(point: Point) {
        this.pixelInfoTracker.onHover(point);
    }

    public update() {
        this.place.texture.update();
    }

    public onOut() {
        this.pixelInfoTracker.onOut();
    }

    public onWillProfilePick(point: Point) {
        usePickerStore.setState({
            isEnabled: {
                ...usePickerStore.getState().isEnabled,
                color: false,
                profile: false
            }
        });

        useModalStore.getState().open(
            "Профиль",
            h(ProfileView, {
                profile: new Promise<ProfileInfo | null>(async (resolve) => {
                    const pixel = await AppFetch.getPixel(point);
                    if (!pixel.author) return resolve(null);

                    const profile = await AppFetch.userProfile(pixel.author.id);
                    if (!profile) return resolve(null);

                    resolve(profile);
                })
            })
        );
    }

    public onWillColorPick(color: AppColor) {
        usePickerStore.setState({
            isEnabled: {
                ...usePickerStore.getState().isEnabled,
                color: false,
                profile: false
            }
        });

        this.pointer.background.tint = color;
        this.pointer.border.tint = color.getReadableColor();

        usePaletteStore.getState().addAndSelect(color);
    }
}
