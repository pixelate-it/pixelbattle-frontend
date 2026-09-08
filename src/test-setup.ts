import { vi } from "vitest";

// idb-keyval (used by useOverlayStore's persist middleware) needs a real
// IndexedDB, which jsdom doesn't provide - every setState touching that
// store would otherwise reject in the background with "indexedDB is not
// defined". Same problem as localStorage below; fake it the same way.
const idbMemoryStore = new Map<string, unknown>();

vi.mock("idb-keyval", () => ({
    createStore: () => null,
    get: async (key: string) => idbMemoryStore.get(key),
    set: async (key: string, value: unknown) => {
        idbMemoryStore.set(key, value);
    },
    del: async (key: string) => {
        idbMemoryStore.delete(key);
    }
}));

// Node's own experimental Web Storage API throws when accessed without
// --localstorage-file, and can shadow jsdom's working implementation
// depending on init order. Force a reliable in-memory localStorage so
// zustand's persist middleware (createJSONStorage) never sees it fail.
class MemoryStorage implements Storage {
    private store = new Map<string, string>();

    get length() {
        return this.store.size;
    }

    clear() {
        this.store.clear();
    }

    getItem(key: string) {
        return this.store.get(key) ?? null;
    }

    key(index: number) {
        return Array.from(this.store.keys())[index] ?? null;
    }

    removeItem(key: string) {
        this.store.delete(key);
    }

    setItem(key: string, value: string) {
        this.store.set(key, String(value));
    }
}

Object.defineProperty(globalThis, "localStorage", {
    value: new MemoryStorage(),
    configurable: true,
    writable: true
});

// jsdom doesn't implement matchMedia at all - isTouchDevice() (and anything
// else probing a media feature) throws "matchMedia is not a function"
// rather than getting a real answer. Always reports no match: tests run
// under a fake fine/precise pointer, same as a desktop browser.
Object.defineProperty(window, "matchMedia", {
    value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false
    }),
    configurable: true,
    writable: true
});
