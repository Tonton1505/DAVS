import client from "../lib/axios/client";
import type { Notification } from "../common/constants/types";

export interface NotificationDto {
  id: string;
  title: string;
  message?: string;
  body?: string;
  detail?: string;
  type?: "PIPELINE" | "AI_JOB" | "SHARE" | "SYSTEM" | string;
  link?: string | null;
  targetUrl?: string | null;
  read?: boolean;
  isRead?: boolean;
  unread?: boolean;
  createdAt?: string | null;
}

type NotificationsResponse =
  | NotificationDto[]
  | {
      items?: NotificationDto[];
      content?: NotificationDto[];
      notifications?: NotificationDto[];
      unreadCount?: number;
    };

export const MOCK_NOTIFICATIONS: Notification[] = [
  {
    id: "notif-stage4-pipeline",
    title: "Data Pipeline đã sẵn sàng",
    detail: "Bạn có thể làm sạch dữ liệu theo quy trình 5 tầng hoặc kết nối trực tiếp MySQL.",
    unread: true,
    type: "PIPELINE",
    link: "/pipeline",
  },
  {
    id: "notif-stage4-sql",
    title: "SQL Query Workspace mới",
    detail: "Truy vấn trực tiếp trên Workbook hoặc MySQL và lưu thành dữ liệu sạch.",
    unread: true,
    type: "SYSTEM",
    link: "/sql-workspace",
  },
];

function mapDtoToNotification(dto: NotificationDto): Notification {
  const isRead = dto.isRead ?? dto.read;
  const unread = dto.unread !== undefined ? Boolean(dto.unread) : isRead !== undefined ? !isRead : true;
  return {
    id: String(dto.id),
    title: dto.title || "Thông báo hệ thống",
    detail: dto.detail ?? dto.message ?? dto.body ?? "",
    unread,
    type: dto.type,
    link: dto.link ?? dto.targetUrl ?? null,
    createdAt: dto.createdAt ?? null,
  };
}

function extractNotificationDtos(data: NotificationsResponse | undefined): NotificationDto[] {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.items)) return data.items;
  if (Array.isArray(data.content)) return data.content;
  if (Array.isArray(data.notifications)) return data.notifications;
  return [];
}

export const notificationService = {
  async list(): Promise<Notification[]> {
    try {
      const response = await client.get<NotificationsResponse>("/v1/notifications");
      return extractNotificationDtos(response.data).map(mapDtoToNotification);
    } catch {
      return [];
    }
  },

  async fetchFeed(): Promise<Notification[]> {
    return notificationService.list();
  },

  async getUnreadCount(): Promise<number> {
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
    try {
      await client.patch(`/v1/notifications/${encodeURIComponent(id)}/read`);
    } catch {
      // Non-blocking fallback when backend endpoint is temporarily unavailable
    }
  },

  async markAllAsRead(): Promise<void> {
    try {
      await client.post("/v1/notifications/read-all");
    } catch {
      // Non-blocking fallback when backend endpoint is temporarily unavailable
    }
  },
};
