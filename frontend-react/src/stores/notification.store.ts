import { create } from "zustand";
import type { Notification } from "../common/constants/types";
import { notificationService } from "../services/notification.service";

type State = {
  items: Notification[];
  loading: boolean;
  load: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  readAll: () => Promise<void>;
};

export const useNotificationStore = create<State>((set) => ({
  items: [],
  loading: false,
  load: async () => {
    set({ loading: true });
    try {
      const items = await notificationService.list();
      set({ items, loading: false });
    } catch {
      set({ items: [], loading: false });
    }
  },
  markRead: async (id: string) => {
    set((s) => ({
      items: s.items.map((n) => (n.id === id ? { ...n, unread: false } : n)),
    }));
    await notificationService.markAsRead(id);
  },
  readAll: async () => {
    set((s) => ({ items: s.items.map((n) => ({ ...n, unread: false })) }));
    await notificationService.markAllAsRead();
  },
}));
