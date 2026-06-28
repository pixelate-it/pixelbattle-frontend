import { get, set, del } from "idb-keyval";
import OverlaysMigration from "./migrations/overlays";

export const indexedDBStorage = {
    getItem: async (name: string) => {
        const value = await get(name);
        return value || null;
    },
    setItem: async (name: string, value: unknown) => {
        await set(name, value);
    },
    removeItem: async (name: string) => {
        await del(name);
    },
    migrate: () => {
        if (OverlaysMigration.check()) OverlaysMigration.migrate();
    }
};
