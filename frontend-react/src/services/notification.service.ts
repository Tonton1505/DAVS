import type { Notification } from "../common/constants/types";

// Backend sends email notifications via NotificationService and does not expose an in-app feed API.
export const notificationService = {
  list: async (): Promise<Notification[]> => [],
};
