import {
  Bookmark,
  BookOpen,
  BrainCircuit,
  Clock,
  Compass,
  Database,
  Home,
  Settings,
  Share2,
  Star,
  Tags,
  Terminal,
  Trash2,
  UserRoundCog,
  Users,
  Workflow,
} from "lucide-react";
import type { Role } from "../constants/types";

export interface MenuItemConfig {
  label: string;
  to: string;
  icon: typeof Home;
  roles: readonly Role[];
}

export interface MenuGroupConfig {
  key: "personal" | "data-ai" | "admin";
  title: string;
  items: readonly MenuItemConfig[];
}

export const MENU_GROUPS: readonly MenuGroupConfig[] = [
  {
    key: "personal",
    title: "Cá nhân & Khám phá",
    items: [
      {
        label: "Trang chủ",
        to: "/",
        icon: Home,
        roles: ["viewer", "explorer", "creator", "admin"],
      },
      {
        label: "Khám phá / Dự án",
        to: "/projects",
        icon: Compass,
        roles: ["viewer", "explorer", "creator", "admin"],
      },
      {
        label: "Yêu thích",
        to: "/favorites",
        icon: Star,
        roles: ["viewer", "explorer", "creator", "admin"],
      },
      {
        label: "Gần đây",
        to: "/recents",
        icon: Clock,
        roles: ["viewer", "explorer", "creator", "admin"],
      },
      {
        label: "Chia sẻ với tôi",
        to: "/shared-with-me",
        icon: Share2,
        roles: ["viewer", "explorer", "creator", "admin"],
      },
      {
        label: "Bộ sưu tập",
        to: "/collections",
        icon: Bookmark,
        roles: ["viewer", "explorer", "creator", "admin"],
      },
    ],
  },
  {
    key: "data-ai",
    title: "Data & AI",
    items: [
      {
        label: "Data Pipeline",
        to: "/pipeline",
        icon: Workflow,
        roles: ["creator", "admin"],
      },
      {
        label: "SQL Workspace",
        to: "/sql-workspace",
        icon: Terminal,
        roles: ["creator", "admin"],
      },
      {
        label: "AI Studio",
        to: "/ai-studio",
        icon: BrainCircuit,
        roles: ["creator", "admin"],
      },
      {
        label: "Stories",
        to: "/stories",
        icon: BookOpen,
        roles: ["creator", "admin"],
      },
    ],
  },
  {
    key: "admin",
    title: "Dữ liệu & Quản trị",
    items: [
      {
        label: "Nguồn dữ liệu",
        to: "/data-sources",
        icon: Database,
        roles: ["creator", "admin"],
      },
      { label: "Nhãn dữ liệu", to: "/labels", icon: Tags, roles: ["creator", "admin"] },
      { label: "Người dùng", to: "/admin/users", icon: Users, roles: ["admin"] },
      { label: "Nhóm", to: "/admin/groups", icon: UserRoundCog, roles: ["admin"] },
      { label: "Thùng rác", to: "/recycle-bin", icon: Trash2, roles: ["creator", "admin"] },
      { label: "Cài đặt", to: "/admin/settings", icon: Settings, roles: ["admin"] },
    ],
  },
] as const;

export const MENU = MENU_GROUPS.flatMap((group) => group.items);
