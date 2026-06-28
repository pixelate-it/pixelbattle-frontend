import { Viewport } from "pixi-viewport";
import type { DragEvent } from "pixi-viewport/dist/types";
import { Container, Point, FederatedPointerEvent } from "pixi.js";
import { h, type RefObject } from "preact";
import { AppColor, AppFetch, AppWebSocket } from "@classes";
import {
    usePaletteStore,
    useProfileStore,
    useCoordinatesStore,
    useInfoStore,
    usePickerStore,
    useNotificationsStore,
    usePlaceStore,
    useCooldownStore,
    useOverlayStore,
    OverlayViewMode,
    useModalStore,
    useSnapshotStore
} from "@stores";
import { ClientNotificationMap, KeyEventType } from "@utils";
import { PlacePointer } from "./PlacePointer";
import { PlaceView } from "./PlaceView";
import { PlaceSnapshot } from "./PlaceSnapshot/index";
import { PlaceOverlays } from "./PlaceOverlays";
import { config } from "@config";
import { ProfileView } from "@components";
import { type ProfileInfo } from "@interfaces";
import { bus } from "@utils/events";

type Reason = "Cooldown" | "Not logged" | "Game ended" | "Banned";

export class PlaceContainer extends Container {
    private pointer = new PlacePointer();
    private place = new PlaceView();
    private overlay: PlaceOverlays;
    public snapshot: PlaceSnapshot;

    private pixelInfo = {
        lastPoint: new Point(-1, -1),
        lastPointTimeout: -1,
        timeoutId: -1
    };

    constructor(
        private viewport: Viewport,
        private canvasRef: RefObject<HTMLCanvasElement>
    ) {
        super();
        this.snapshot = new PlaceSnapshot(viewport);
        this.overlay = new PlaceOverlays(viewport);
        this.setup();
    }

    private pickColorAt = (placePoint: Point) => {
        const overlays = useOverlayStore.getState();
        const image = usePlaceStore.getState().image!;

        const getColorFromOverlay = (current: number) => {
            const overlay = overlays.overlays[current];
            const pos = overlay.position;
            const img = overlay.image;
            const isOnTop =
                placePoint.x >= pos.x &&
                placePoint.y >= pos.y &&
                placePoint.x < pos.x + img.size.x &&
                placePoint.y < pos.y + img.size.y;

            if (!isOnTop) return undefined;

            const overlayPoint = new Point(
                placePoint.x - pos.x,
                placePoint.y - pos.y
            );
            const color = overlay.getPixel(
                overlayPoint,
                image.getPixel(placePoint)
            );
            if (img.getPixel(overlayPoint).alpha > 0) return color;
            return undefined;
        };

        if (overlays.current !== -1)
            if (overlays.viewMode === OverlayViewMode.All)
                for (let i = overlays.overlays.length - 1; i >= 0; i--) {
                    const v = getColorFromOverlay(i);
                    if (undefined === v) continue;
                    else return v;
                }
            else if (OverlayViewMode.Single === overlays.viewMode) {
                const v = getColorFromOverlay(overlays.current);
                if (v) return v;
            }

        return image.getPixel(placePoint);
    };

    public onClick(event: DragEvent) {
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

        const color = this.pickColorAt(placePoint);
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

    public setup() {
        this.on("cant-place", this.onCantPlace.bind(this));

        this.viewport.on("drag-start", this.onDragStart.bind(this));
        this.viewport.on("drag-end", this.onDragEnd.bind(this));

        this.place.on("will-place", this.onWillPlace.bind(this));
        this.place.on("place", this.onPlace.bind(this));
        this.place.on("will-color-pick", this.onWillColorPick.bind(this));
        this.place.on("hover", this.onHover.bind(this));
        this.place.on("out", this.onOut.bind(this));

        bus.on("place:key_down", ({ key }) => {
            if (key === KeyEventType.COLOR_PICK) {
                const color = this.pickColorAt(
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
        });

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
        useCoordinatesStore.setState({ coordinates: point.clone() });
        this.pointer.hover(point);

        if (this.pixelInfo.lastPoint.equals(point)) return;
        if (this.pixelInfo.timeoutId !== -1) {
            window.clearTimeout(this.pixelInfo.timeoutId);
            this.pixelInfo.timeoutId = -1;
        }

        useCoordinatesStore.getState().info = "loading";
        this.pixelInfo.lastPoint = point.clone();
        this.pixelInfo.timeoutId = window.setTimeout(() => {
            if (
                useCoordinatesStore.getState().coordinates.x === -1 ||
                useCoordinatesStore.getState().coordinates.y === -1
            ) {
                return;
            }
            useCoordinatesStore.getState().fetchInfo();
        }, config.time.pixelInfo);
    }

    public update() {
        this.place.texture.update();
    }

    public onOut() {
        useCoordinatesStore.getState().removeCoordinates();
        this.pointer.out();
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
