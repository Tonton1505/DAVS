import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GlobalTruncationTooltip from "../GlobalTruncationTooltip";

function mockOverflow(
  el: HTMLElement,
  opts: { scrollWidth?: number; clientWidth?: number; scrollHeight?: number; clientHeight?: number },
) {
  Object.defineProperty(el, "scrollWidth", { value: opts.scrollWidth ?? 100, configurable: true });
  Object.defineProperty(el, "clientWidth", { value: opts.clientWidth ?? 100, configurable: true });
  Object.defineProperty(el, "scrollHeight", { value: opts.scrollHeight ?? 20, configurable: true });
  Object.defineProperty(el, "clientHeight", { value: opts.clientHeight ?? 20, configurable: true });
  el.getBoundingClientRect = () =>
    ({
      left: 120,
      top: 100,
      right: 260,
      bottom: 120,
      width: 140,
      height: 20,
      x: 120,
      y: 100,
      toJSON: () => ({}),
    }) as DOMRect;
}

describe("GlobalTruncationTooltip", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows full text on hover over truncated element and hides on pointerout", () => {
    render(
      <>
        <GlobalTruncationTooltip />
        <span data-testid="long-title" className="truncate" title="Native title">
          Dự báo Doanh thu Q4 (Linear Regression)
        </span>
      </>,
    );

    const el = screen.getByTestId("long-title");
    mockOverflow(el, { scrollWidth: 320, clientWidth: 140 });

    fireEvent.pointerOver(el, { bubbles: true, pointerType: "mouse" });
    expect(screen.queryByTestId("global-truncation-tooltip")).not.toBeInTheDocument();
    // Native title suppressed while active to avoid double tooltips
    expect(el.getAttribute("title")).toBeNull();

    act(() => {
      vi.advanceTimersByTime(120);
    });

    const tip = screen.getByTestId("global-truncation-tooltip");
    expect(tip).toHaveTextContent("Dự báo Doanh thu Q4 (Linear Regression)");

    fireEvent.pointerOut(el, { bubbles: true, relatedTarget: document.body });
    expect(screen.queryByTestId("global-truncation-tooltip")).not.toBeInTheDocument();
    // Native title restored cleanly after leaving
    expect(el.getAttribute("title")).toBe("Native title");
  });

  it("shows full text for vertically clamped (line-clamp-*) elements and ignores non-overflowing text", () => {
    render(
      <>
        <GlobalTruncationTooltip />
        <p data-testid="clamped-note" className="line-clamp-2">
          Ghi chú dài nhiều dòng bị cắt bởi dấu ba chấm khi vượt quá hai dòng hiển thị.
        </p>
        <span data-testid="short-title" className="truncate">
          Ngắn gọn
        </span>
      </>,
    );

    const shortEl = screen.getByTestId("short-title");
    mockOverflow(shortEl, { scrollWidth: 60, clientWidth: 140 });
    fireEvent.pointerOver(shortEl, { bubbles: true, pointerType: "mouse" });
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.queryByTestId("global-truncation-tooltip")).not.toBeInTheDocument();

    const clampedEl = screen.getByTestId("clamped-note");
    mockOverflow(clampedEl, { scrollHeight: 80, clientHeight: 36 });
    fireEvent.pointerOver(clampedEl, { bubbles: true, pointerType: "mouse" });
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(screen.getByTestId("global-truncation-tooltip")).toHaveTextContent(
      "Ghi chú dài nhiều dòng bị cắt bởi dấu ba chấm khi vượt quá hai dòng hiển thị.",
    );

    // Dismiss immediately on Escape or scroll
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("global-truncation-tooltip")).not.toBeInTheDocument();
  });
});
