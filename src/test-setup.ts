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
