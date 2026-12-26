import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface TooltipState {
  text: string;
  anchorRect: DOMRect;
  element: HTMLElement;
}

const SKIP_TAGS = new Set([
  "HTML",
  "BODY",
  "MAIN",
  "INPUT",
  "TEXTAREA",
  "SELECT",
  "OPTION",
  "TABLE",
  "THEAD",
  "TBODY",
  "TR",
]);

const MAX_ANCESTOR_DEPTH = 4;
const MAX_TOOLTIP_LENGTH = 1000;
const SHOW_DELAY_MS = 100;
const VIEWPORT_PADDING = 12;
const ANCHOR_GAP = 8;

function isTruncatedElement(el: HTMLElement): boolean {
  if (SKIP_TAGS.has(el.tagName) || el.isContentEditable) {
    return false;
  }

  // Check overflow first (fast path — skips most elements without expensive style checks)
  const horizontalOverflow = el.scrollWidth > el.clientWidth + 1;
  const verticalOverflow = el.scrollHeight > el.clientHeight + 1;
  if (!horizontalOverflow && !verticalOverflow) {
    return false;
  }

  const className = typeof el.className === "string" ? el.className : "";
  const hasTruncateClass =
    className.includes("truncate") || className.includes("line-clamp-");

  if (hasTruncateClass) {
    return true;
  }

  const style = window.getComputedStyle(el);
  const isEllipsis =
    style.textOverflow === "ellipsis" &&
    (style.overflowX === "hidden" || style.overflowX === "clip" || style.overflow === "hidden");

  if (horizontalOverflow && isEllipsis) {
    return true;
  }

  const lineClamp = style.webkitLineClamp || style.getPropertyValue("-webkit-line-clamp");
  const isLineClamped = Boolean(lineClamp && lineClamp !== "none" && lineClamp !== "0");
  if (verticalOverflow && isLineClamped) {
    return true;
  }

  return false;
}

function getFullText(el: HTMLElement): string {
  const explicit = el.getAttribute("data-full-text");
  if (explicit && explicit.trim()) {
    return explicit.trim();
  }
  const savedTitle = el.getAttribute("data-davs-saved-title");
  const rawContent = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  if (rawContent) {
    return rawContent;
  }
  return (savedTitle ?? el.getAttribute("title") ?? "").trim();
}

function findTruncatedTarget(startNode: EventTarget | null): HTMLElement | null {
  if (!(startNode instanceof Element)) {
    return null;
  }
  let current: Element | null = startNode;
  for (let depth = 0; depth <= MAX_ANCESTOR_DEPTH && current; depth++) {
    if (current instanceof HTMLElement && isTruncatedElement(current)) {
      const text = getFullText(current);
      if (text.length > 0 && text.length <= MAX_TOOLTIP_LENGTH) {
        return current;
      }
      return null;
    }
    current = current.parentElement;
  }
  return null;
}

function restoreNativeTitle(el: HTMLElement | null): void {
  if (!el) return;
  const saved = el.getAttribute("data-davs-saved-title");
  if (saved !== null) {
    el.setAttribute("title", saved);
    el.removeAttribute("data-davs-saved-title");
  }
}

function suppressNativeTitle(el: HTMLElement): void {
  const nativeTitle = el.getAttribute("title");
  if (nativeTitle !== null && el.getAttribute("data-davs-saved-title") === null) {
    el.setAttribute("data-davs-saved-title", nativeTitle);
    el.removeAttribute("title");
  }
}

export default function GlobalTruncationTooltip() {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; ready: boolean }>({
    left: 0,
    top: 0,
    ready: false,
  });

  const tooltipRef = useRef<HTMLDivElement>(null);
  const showTimerRef = useRef<number | null>(null);
  const activeElRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const clearShowTimer = () => {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
    };

    const hideTooltip = () => {
      clearShowTimer();
      restoreNativeTitle(activeElRef.current);
      activeElRef.current = null;
      setTooltip(null);
      setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
    };

    const scheduleShow = (target: HTMLElement) => {
      if (activeElRef.current === target) {
        return;
      }
      clearShowTimer();
      restoreNativeTitle(activeElRef.current);
      activeElRef.current = target;
      // Suppress native delayed tooltip immediately so only our styled tooltip appears
      suppressNativeTitle(target);

      showTimerRef.current = window.setTimeout(() => {
        showTimerRef.current = null;
        if (!target.isConnected) {
          hideTooltip();
          return;
        }
        const text = getFullText(target);
        if (!text) {
          hideTooltip();
          return;
        }
        const rect = target.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) {
          hideTooltip();
          return;
        }
        setCoords({ left: 0, top: 0, ready: false });
        setTooltip({ text, anchorRect: rect, element: target });
      }, SHOW_DELAY_MS);
    };

    const handlePointerOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const hit = findTruncatedTarget(event.target);
      if (hit) {
        scheduleShow(hit);
      } else if (activeElRef.current) {
        hideTooltip();
      }
    };

    const handlePointerOut = (event: PointerEvent) => {
      if (!activeElRef.current) return;
      const next = event.relatedTarget;
      if (next instanceof Node && activeElRef.current.contains(next)) {
        return;
      }
      const nextHit = findTruncatedTarget(next);
      if (nextHit && nextHit === activeElRef.current) {
        return;
      }
      hideTooltip();
    };

    const handleFocusIn = (event: FocusEvent) => {
      const hit = findTruncatedTarget(event.target);
      if (hit) {
        scheduleShow(hit);
      }
    };

    const handleFocusOut = () => {
      hideTooltip();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        hideTooltip();
      }
    };

    document.addEventListener("pointerover", handlePointerOver, { passive: true });
    document.addEventListener("pointerout", handlePointerOut, { passive: true });
    document.addEventListener("pointerdown", hideTooltip, { passive: true });
    document.addEventListener("focusin", handleFocusIn, { passive: true });
    document.addEventListener("focusout", handleFocusOut, { passive: true });
    document.addEventListener("scroll", hideTooltip, { capture: true, passive: true });
    window.addEventListener("resize", hideTooltip, { passive: true });
    window.addEventListener("blur", hideTooltip);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      clearShowTimer();
      restoreNativeTitle(activeElRef.current);
      activeElRef.current = null;
      document.removeEventListener("pointerover", handlePointerOver);
      document.removeEventListener("pointerout", handlePointerOut);
      document.removeEventListener("pointerdown", hideTooltip);
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
      document.removeEventListener("scroll", hideTooltip, { capture: true });
      window.removeEventListener("resize", hideTooltip);
      window.removeEventListener("blur", hideTooltip);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tooltip || !tooltipRef.current) return;
    const tipRect = tooltipRef.current.getBoundingClientRect();
    const { anchorRect } = tooltip;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Default: above anchor, centered; flip below if insufficient space on top
    let top = anchorRect.top - tipRect.height - ANCHOR_GAP;
    if (top < VIEWPORT_PADDING) {
      top = anchorRect.bottom + ANCHOR_GAP;
    }
    if (top + tipRect.height > vh - VIEWPORT_PADDING) {
      top = Math.max(VIEWPORT_PADDING, vh - tipRect.height - VIEWPORT_PADDING);
    }

    let left = anchorRect.left + anchorRect.width / 2 - tipRect.width / 2;
    if (left + tipRect.width > vw - VIEWPORT_PADDING) {
      left = vw - tipRect.width - VIEWPORT_PADDING;
    }
    if (left < VIEWPORT_PADDING) {
      left = VIEWPORT_PADDING;
    }

    setCoords({ left: Math.round(left), top: Math.round(top), ready: true });
  }, [tooltip]);

  if (!tooltip || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      ref={tooltipRef}
      role="tooltip"
      data-testid="global-truncation-tooltip"
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        opacity: coords.ready ? 1 : 0,
      }}
      className="pointer-events-none fixed z-[9999] max-w-md whitespace-pre-wrap break-words rounded-lg border border-white/15 bg-ink px-3 py-2 text-xs font-medium leading-relaxed text-white shadow-xl transition-opacity duration-100"
    >
      {tooltip.text}
    </div>,
    document.body,
  );
}
