import client from "../lib/axios/client";
import type { Notification } from "../common/constants/types";

export interface NotificationDto {
  id: string;
  title: string;
  message?: string;
  detail?: string;
  type?: "PIPELINE" | "AI_JOB" | "SHARE" | "SYSTEM" | string;
  link?: string | null;
  read?: boolean;
  unread?: boolean;
  createdAt?: string;
}

export const MOCK_NOTIFICATIONS: Notification[] = [
  {
    id: "notif-stage4-pipeline",
    title: "Data Pipeline đã sẵn sàng",
    detail: "Bạn có thể làm sạch dữ liệu theo quy trình 5 tầng hoặc kết nối trực tiếp MySQL.",
    unread: true,
  },
  {
    id: "notif-stage4-sql",
    title: "SQL Query Workspace mới",
    detail: "Truy vấn trực tiếp trên Workbook hoặc MySQL và lưu thành dữ liệu sạch.",
    unread: true,
  },
];

const IN_APP_NOTIFICATIONS_ENABLED =
  import.meta.env.VITE_ENABLE_IN_APP_NOTIFICATIONS === "true";

function mapDtoToNotification(dto: NotificationDto): Notification {
  return {
    id: dto.id,
    title: dto.title,
    detail: dto.detail ?? dto.message ?? "",
    unread: dto.unread !== undefined ? dto.unread : !(dto.read ?? false),
  };
}

export const notificationService = {
  async list(): Promise<Notification[]> {
    if (!IN_APP_NOTIFICATIONS_ENABLED) {
      return [];
    }
    try {
      const response = await client.get<NotificationDto[]>("/v1/notifications");
      if (Array.isArray(response.data)) {
        return response.data.map(mapDtoToNotification);
      }
      return [];
    } catch {
      return [];
    }
  },

  async fetchFeed(): Promise<Notification[]> {
    try {
      const response = await client.get<NotificationDto[]>("/v1/notifications");
      return Array.isArray(response.data) ? response.data.map(mapDtoToNotification) : [];
    } catch {
      return [...MOCK_NOTIFICATIONS];
    }
  },

  async getUnreadCount(): Promise<number> {
    if (!IN_APP_NOTIFICATIONS_ENABLED) {
      return 0;
    }
    try {
      const response = await client.get<{ unreadCount?: number; count?: number }>(
        "/v1/notifications/unread-count",
      );
      return response.data?.unreadCount ?? response.data?.count ?? 0;
    } catch {
      return 0;
    }
  },

  async markAsRead(id: string): Promise<void> {
    if (!IN_APP_NOTIFICATIONS_ENABLED) {
      return;
    }
    try {
      await client.patch(`/v1/notifications/${id}/read`);
    } catch {
      // Fallback gracefully when backend in-app notification endpoint is not enabled yet.
    }
  },

  async markAllAsRead(): Promise<void> {
    if (!IN_APP_NOTIFICATIONS_ENABLED) {
      return;
    }
    try {
      await client.post("/v1/notifications/read-all");
    } catch {
      // Fallback gracefully when backend in-app notification endpoint is not enabled yet.
    }
  },
};
