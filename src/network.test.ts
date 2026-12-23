import { describe, expect, it } from "vitest";
import { networkConfig } from "../vite/network";

describe("frontend network settings", () => {
    it("uses separate local listeners by default", () => {
        expect(networkConfig({})).toEqual({
            backend: "http://localhost:8080",
            socket: "http://localhost:4080",
            port: 9001,
            help: "",
        });
    });

    it("supports a shared public origin and a custom frontend port", () => {
        const env = {
            FRONTEND_PORT: "9100",
            VITE_BACKEND: "https://api.example.org/",
        };
        expect(networkConfig(env)).toMatchObject({
            port: 9100,
            backend: "https://api.example.org",
            socket: "https://api.example.org",
        });
        expect(
            networkConfig({ ...env, VITE_SOCKET: "https://ws.example.org/" })
                .socket,
        ).toBe("https://ws.example.org");
    });

    it("rejects invalid ports, credentials, paths and mixed content", () => {
        for (const value of ["65536", "0", "9000x"])
            expect(() => networkConfig({ FRONTEND_PORT: value })).toThrow(
                "FRONTEND_PORT",
            );
        for (const value of [
            "https://user@example.org",
            "https://example.org/api",
            "file:///tmp",
        ])
            expect(() => networkConfig({ VITE_BACKEND: value })).toThrow(
                "VITE_BACKEND",
            );
        expect(() =>
            networkConfig({
                VITE_BACKEND: "https://api.example.org",
                VITE_SOCKET: "http://ws.example.org",
            }),
        ).toThrow("HTTPS");
    });
});
