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
    try {
      const response = await client.get<NotificationDto[]>("/v1/notifications");
      if (Array.isArray(response.data)) {
        return response.data.map(mapDtoToNotification);
      }
      return [];
    } catch {
      return [...MOCK_NOTIFICATIONS];
    }
  },

  async getUnreadCount(): Promise<number> {
    try {
      const response = await client.get<{ unreadCount?: number; count?: number }>(
        "/v1/notifications/unread-count",
      );
      return response.data?.unreadCount ?? response.data?.count ?? 0;
    } catch {
      return MOCK_NOTIFICATIONS.filter((n) => n.unread).length;
    }
  },

  async markAsRead(id: string): Promise<void> {
    try {
      await client.patch(`/v1/notifications/${id}/read`);
    } catch {
      // Fallback gracefully when backend in-app notification endpoint is not enabled yet.
    }
  },

  async markAllAsRead(): Promise<void> {
    try {
      await client.post("/v1/notifications/read-all");
    } catch {
      // Fallback gracefully when backend in-app notification endpoint is not enabled yet.
    }
  },
};
