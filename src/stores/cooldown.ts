import { create } from "zustand";
import { useInfoStore } from "./info";
import { useProfileStore } from "./profile";
import { config } from "@config";
import { useWebsocketStore } from "./websocket";

export interface CooldownState {
    progress: number;
    reqId: number;
    startTime: number;

    hasCooldown: () => boolean;

    start: () => void;
    update: (time: number) => void;
}

export const useCooldownStore = create<CooldownState>((set, get) => ({
    progress: 0,
    reqId: 0,
    startTime: 0,
    hasCooldown() {
        return get().reqId !== 0;
    },
    start: () => {
        const oldId = get().reqId;
        if (oldId) cancelAnimationFrame(oldId);

        const startTime = performance.now();

        const run = (time: number) => get().update(time);
        const reqId = requestAnimationFrame(run);

        set({ startTime, reqId });
    },
    update: (time: number) => {
        const { startTime, reqId } = get();
        const { info } = useInfoStore.getState();
        const { isStaff } = useProfileStore.getState();

        if (!info || !reqId) return;

        const baseCooldown = isStaff() ? config.cooldown.staff : info.cooldown;
        const cooldownDuration =
            config.cooldown.buffer +
            useWebsocketStore.getState().averageRTT +
            baseCooldown;

        const elapsed = time - startTime;
        const progress = Math.min(elapsed / cooldownDuration, 1);

        if (progress >= 1) {
            cancelAnimationFrame(reqId);
            set({ progress: 0, reqId: 0 });
            return;
        }

        set({
            progress: progress * 100,
            reqId: requestAnimationFrame((nextTime) => get().update(nextTime))
        });
    }
}));
