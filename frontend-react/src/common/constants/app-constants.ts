import type { Role } from "./types";
export const ROLE_LABELS: Record<Role, string> = {
  admin: "Quản trị viên",
  creator: "Người sáng tạo",
  explorer: "Người khám phá",
  viewer: "Người xem",
};

const BACKEND_SITE_ROLE_LABELS: Record<string, string> = {
  SITE_ADMIN: ROLE_LABELS.admin,
  ADMIN: ROLE_LABELS.admin,
  CREATOR: ROLE_LABELS.creator,
  EXPLORER: ROLE_LABELS.explorer,
  VIEWER: ROLE_LABELS.viewer,
};

/**
 * Formats a backend site role enum (e.g. VIEWER, CREATOR, SITE_ADMIN) into a localized Vietnamese label.
 */
export function formatSiteRoleLabel(role?: string | null): string {
  if (!role) return "";
  return BACKEND_SITE_ROLE_LABELS[role.trim().toUpperCase()] ?? role;
}
export const CHART_COLORS = ["#111827", "#4B5563", "#9CA3AF", "#D1D5DB", "#E5E7EB", "#C62828"];
export const delay = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));
export const formatMillions = (n: number) => `${n} triệu`;
