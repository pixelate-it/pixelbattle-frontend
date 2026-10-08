import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { AppFetch } from "@classes";
import { useLocaleStore, useModalStore } from "@stores";
import { BanForm } from "./index";
import ruCatalog from "@locales/ru.json";

/* JSX would make this a .tsx, which the suite's `src/**\/*.test.ts` glob does
 * not pick up - so the tree is built with h() instead. */
function mount(props: { alreadyBanned?: boolean } = {}) {
    const container = document.createElement("div");
    document.body.appendChild(container);

    act(() => {
        render(h(BanForm, { userId: "42", ...props }), container);
    });

    return container;
}

function byText(container: HTMLElement, text: string) {
    const match = [...container.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === text,
    );

    if (!match) throw new Error(`No button labelled "${text}"`);
    return match;
}

function click(element: Element) {
    act(() => {
        element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
}

function typeCustomDays(container: HTMLElement, value: string) {
    const field = container.querySelector<HTMLInputElement>(
        'input[type="number"]',
    );
    if (!field) throw new Error("No custom-term field");

    act(() => {
        field.value = value;
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
}

function toggleRollback(container: HTMLElement) {
    const checkbox = container.querySelector<HTMLInputElement>("#ban-rollback");
    if (!checkbox) throw new Error("No rollback checkbox");

    act(() => {
        checkbox.checked = !checkbox.checked;
        checkbox.dispatchEvent(new Event("change", { bubbles: true }));
        checkbox.dispatchEvent(new Event("input", { bubbles: true }));
    });
}

/** Lets queued promise callbacks run while fake timers are installed. */
async function settle() {
    await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
    });
}

describe("BanForm", () => {
    let ban: ReturnType<typeof vi.spyOn>;
    let rollback: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        vi.useFakeTimers();

        /* detectLocale() reads navigator.languages, which is "en-US" under
         * jsdom - so assertions would be against whatever en.json happens to
         * say. Pinned to the source language instead - dot-namespaced keys
         * need the real ru catalog loaded to resolve to Russian text. */
        useLocaleStore.setState({ locale: "ru", catalog: ruCatalog });

        // The form lives in a modal, and closing it is how "the ban went
        // through" is signalled - seed one so close() is observable.
        useModalStore.setState({ modal: { title: "Бан", children: null } });

        ban = vi
            .spyOn(AppFetch, "banUser")
            .mockResolvedValue({ player: "42" } as never);
        rollback = vi
            .spyOn(AppFetch, "rollbackUser")
            .mockResolvedValue({ pixels: 1312 } as never);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        document.body.innerHTML = "";
        useModalStore.setState({ modal: null });
    });

    it("bans without touching the canvas when the rollback box is left off", async () => {
        const container = mount();

        click(byText(container, "Забанить"));
        await settle();

        expect(ban).toHaveBeenCalledTimes(1);
        expect(rollback).not.toHaveBeenCalled();
    });

    it("previews with apply:false, so clicking through windows reverts nothing", async () => {
        const container = mount();

        toggleRollback(container);

        await act(async () => {
            vi.advanceTimersByTime(600);
        });
        await settle();

        expect(rollback).toHaveBeenCalledTimes(1);
        expect(rollback.mock.calls[0][0]).toMatchObject({
            id: "42",
            hours: 3,
            apply: false,
        });
        expect(container.textContent).toContain("Будет откачено");
    });

    it("debounces the preview - one request for a run through the presets", async () => {
        const container = mount();

        toggleRollback(container);

        for (const label of ["1 час", "6 часов", "12 часов", "24 часа"]) {
            click(byText(container, label));
            await act(async () => {
                vi.advanceTimersByTime(100);
            });
        }

        await act(async () => {
            vi.advanceTimersByTime(600);
        });
        await settle();

        expect(rollback).toHaveBeenCalledTimes(1);
        expect(rollback.mock.calls[0][0]).toMatchObject({
            hours: 24,
            apply: false,
        });
    });

    it("bans first, then applies the rollback for the chosen window", async () => {
        const container = mount();

        toggleRollback(container);
        click(byText(container, "12 часов"));

        // Let the preview settle so the apply call is the last one.
        await act(async () => {
            vi.advanceTimersByTime(600);
        });
        await settle();
        rollback.mockClear();

        click(byText(container, "Забанить и откатить"));
        await settle();

        expect(ban).toHaveBeenCalledTimes(1);
        expect(rollback).toHaveBeenCalledTimes(1);

        // The ban has to land first: it is what stops the next pixel while the
        // revert is still running.
        expect(ban.mock.invocationCallOrder[0]).toBeLessThan(
            rollback.mock.invocationCallOrder[0],
        );

        expect(rollback.mock.calls[0][0]).toMatchObject({
            id: "42",
            hours: 12,
            apply: true,
            // Already banned by the call above - and that one is what allows a
            // permanent term, which the rollback route caps.
            ban: false,
        });

        expect(useModalStore.getState().modal).toBeNull();
    });

    it("sends the ban term as an absolute timestamp, or omits it for a permanent ban", async () => {
        vi.setSystemTime(new Date("2026-07-30T00:00:00Z"));

        const container = mount();

        click(byText(container, "7 дней"));
        click(byText(container, "Забанить"));
        await settle();

        expect(ban.mock.calls[0][2]).toBe(Date.parse("2026-08-06T00:00:00Z"));

        ban.mockClear();

        click(byText(container, "Навсегда"));
        click(byText(container, "Забанить"));
        await settle();

        expect(ban.mock.calls[0][2]).toBeUndefined();
    });

    it("takes a valid custom term in days", async () => {
        vi.setSystemTime(new Date("2026-07-30T00:00:00Z"));

        const container = mount();

        typeCustomDays(container, "45");
        click(byText(container, "Забанить"));
        await settle();

        expect(ban.mock.calls[0][2]).toBe(
            Date.parse("2026-07-30T00:00:00Z") + 45 * 86_400_000,
        );
    });

    it.each([
        ["-5", "a negative term, which min={1} never enforced"],
        ["0", "zero days"],
        ["1.5", "a fraction of a day"],
    ])("refuses to submit %s (%s)", async (value) => {
        const container = mount();

        typeCustomDays(container, value);

        expect(container.textContent).toContain("Срок в днях");
        expect(byText(container, "Забанить").hasAttribute("disabled")).toBe(
            true,
        );

        click(byText(container, "Забанить"));
        await settle();

        expect(ban).not.toHaveBeenCalled();
    });

    it("leaves the preset standing when the browser rejects the keystrokes", async () => {
        const container = mount();

        /* A number input cannot hold "abc" - it reports value "" - so the
         * unparseable case never reaches the form and the 1-day preset still
         * applies. Pinned because it is the reason banDays' NaN branch is
         * defensive rather than load-bearing. */
        typeCustomDays(container, "abc");

        expect(container.textContent).not.toContain("Срок в днях");

        click(byText(container, "Забанить"));
        await settle();

        expect(ban).toHaveBeenCalledTimes(1);
    });

    it("says so when the preview fails instead of counting forever", async () => {
        rollback.mockRejectedValueOnce(new Error("rate limited"));

        const container = mount();

        toggleRollback(container);

        await act(async () => {
            vi.advanceTimersByTime(600);
        });
        await settle();

        expect(container.textContent).toContain("Не удалось посчитать");
        expect(container.textContent).not.toContain("Считаем...");
    });

    it("retries only the rollback once the ban has gone through", async () => {
        const container = mount();

        toggleRollback(container);
        await act(async () => {
            vi.advanceTimersByTime(600);
        });
        await settle();
        rollback.mockClear();

        rollback.mockRejectedValueOnce({ code: "RollbackTooLarge" });
        click(byText(container, "Забанить и откатить"));
        await settle();

        expect(ban).toHaveBeenCalledTimes(1);
        expect(useModalStore.getState().modal).not.toBeNull();
        expect(container.textContent).toContain("Бан выдан");

        /* A second ban would be refused as AlreadyBanned, and that refusal
         * is what used to stop the rollback from ever running again. */
        click(byText(container, "Повторить откат"));
        await settle();

        expect(ban).toHaveBeenCalledTimes(1);
        expect(rollback).toHaveBeenCalledTimes(2);
        expect(useModalStore.getState().modal).toBeNull();
    });

    it("rolls back without banning when opened for a banned player", async () => {
        /* The profile of a banned player offers no ban, so this is the only
         * way to finish a rollback whose ban went through before the modal
         * was closed. */
        const container = mount({ alreadyBanned: true });

        expect(container.textContent).not.toContain("Причина");
        await act(async () => {
            vi.advanceTimersByTime(600);
        });
        await settle();
        rollback.mockClear();

        click(byText(container, "Откатить"));
        await settle();

        expect(ban).not.toHaveBeenCalled();
        expect(rollback).toHaveBeenCalledTimes(1);
        expect(rollback.mock.calls[0][0]).toMatchObject({
            apply: true,
            ban: false,
        });
        expect(useModalStore.getState().modal).toBeNull();
    });

    it("still rolls back when the ban is refused as already issued", async () => {
        ban.mockRejectedValueOnce({ code: "AlreadyBanned" });

        const container = mount();

        toggleRollback(container);
        await act(async () => {
            vi.advanceTimersByTime(600);
        });
        await settle();
        rollback.mockClear();

        click(byText(container, "Забанить и откатить"));
        await settle();

        expect(rollback).toHaveBeenCalledTimes(1);
        expect(useModalStore.getState().modal).toBeNull();
    });

    it("does not revert anything if the ban itself is refused", async () => {
        ban.mockRejectedValueOnce({ code: 403, message: "Forbidden" });

        const container = mount();

        toggleRollback(container);
        await act(async () => {
            vi.advanceTimersByTime(600);
        });
        await settle();
        rollback.mockClear();

        click(byText(container, "Забанить и откатить"));
        await settle();

        expect(rollback).not.toHaveBeenCalled();
        // Still open, so the moderator can see it did not go through.
        expect(useModalStore.getState().modal).not.toBeNull();
    });
});
