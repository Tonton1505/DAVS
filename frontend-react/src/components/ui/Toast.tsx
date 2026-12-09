import { X } from "lucide-react";
import { useUIStore } from "../../stores/ui.store";
export default function ToastViewport() {
  const { toasts, dismiss } = useUIStore();
  return (
    <div className="pointer-events-none fixed right-5 top-16 z-[100] max-w-sm space-y-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="toast-in pointer-events-auto flex min-w-72 items-center justify-between gap-4 rounded-lg border bg-white p-3.5 text-sm shadow-lg"
        >
          <span className={t.tone === "error" ? "text-primary" : ""}>{t.message}</span>
          <button aria-label="Đóng" onClick={() => dismiss(t.id)}>
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
