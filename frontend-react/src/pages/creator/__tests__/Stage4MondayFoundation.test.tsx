import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { MENU_GROUPS } from "../../../common/permission-config/menu-config";
import { roleCan, routeAccess } from "../../../common/permission-config/role-permissions";
import Sidebar from "../../../components/layout/Sidebar";
import { useAuthStore } from "../../../stores/auth.store";
import {
  DEFAULT_PIPELINE_STEPS,
  executePipelineLocally,
  profileDatasetRows,
} from "../../../services/pipeline.service";
import { SQL_QUICK_TEMPLATES } from "../../../services/sql-workspace.service";
import { notificationService } from "../../../services/notification.service";
import DataPipelinePage from "../DataPipelinePage";
import SqlWorkspacePage from "../SqlWorkspacePage";

describe("Stage 4 Day 14/12 — Services, Data & AI Sidebar Menu & RBAC", () => {
  afterEach(() => {
    useAuthStore.setState({ role: null, name: "", accessToken: null, refreshToken: null });
  });

  it("adds Data & AI menu group with all 4 Stage 4 routes hidden from Viewer", () => {
    const dataAiGroup = MENU_GROUPS.find((g) => g.key === "data-ai");
    expect(dataAiGroup).toBeDefined();
    expect(dataAiGroup!.title).toBe("Data & AI");

    const paths = dataAiGroup!.items.map((item) => item.to);
    expect(paths).toEqual(["/pipeline", "/sql-workspace", "/ai-studio", "/stories"]);

    for (const item of dataAiGroup!.items) {
      expect(item.roles).not.toContain("viewer");
      expect(item.roles).toContain("creator");
      expect(item.roles).toContain("admin");
    }
  });

  it("enforces RBAC routeAccess blocking Viewer on /pipeline, /sql-workspace, /ai-studio, and /stories", () => {
    for (const path of ["/pipeline", "/sql-workspace", "/ai-studio", "/stories", "/stories/s-1"]) {
      const rule = routeAccess.find(([re]) => re.test(path));
      expect(rule, `Expected RBAC rule for ${path}`).toBeDefined();
      expect(roleCan("viewer", rule![1])).toBe(false);
      expect(roleCan("creator", rule![1])).toBe(true);
      expect(roleCan("admin", rule![1])).toBe(true);
    }
  });

  it("renders Data & AI sidebar items for Creator and hides them for Viewer", () => {
    useAuthStore.setState({ role: "creator", name: "Creator Test" });
    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <Sidebar />
      </MemoryRouter>,
    );
    expect(screen.getByText("Data & AI")).toBeInTheDocument();
    expect(screen.getByText("Data Pipeline")).toBeInTheDocument();
    expect(screen.getByText("SQL Workspace")).toBeInTheDocument();
    expect(screen.getByText("AI Studio")).toBeInTheDocument();
    expect(screen.getByText("Stories")).toBeInTheDocument();
    unmount();

    useAuthStore.setState({ role: "viewer", name: "Viewer Test" });
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Sidebar />
      </MemoryRouter>,
    );
    expect(screen.queryByText("Data & AI")).not.toBeInTheDocument();
    expect(screen.queryByText("Data Pipeline")).not.toBeInTheDocument();
    expect(screen.queryByText("SQL Workspace")).not.toBeInTheDocument();
  });

  it("renders /pipeline and /sql-workspace pages without crashing", () => {
    render(
      <MemoryRouter initialEntries={["/pipeline"]}>
        <Routes>
          <Route path="/pipeline" element={<DataPipelinePage />} />
          <Route path="/sql-workspace" element={<SqlWorkspacePage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("data-pipeline-page")).toBeInTheDocument();
  });

  it("profiles dataset rows and executes 4-step pipeline locally accurately", () => {
    const rawRows = [
      { vung: "  Mien Bac  ", doanh_thu: 100 },
      { vung: "  Mien Bac  ", doanh_thu: 100 }, // duplicate
      { vung: "Mien Nam", doanh_thu: 110 },
      { vung: "Mien Trung", doanh_thu: 105 },
      { vung: "Mien Tay", doanh_thu: 102 },
      { vung: "Mien Dong", doanh_thu: null }, // null cell
      { vung: "Outlier", doanh_thu: 99999 }, // IQR outlier
    ];
    const profile = profileDatasetRows("Test_Dataset", rawRows);
    expect(profile.rawRowCount).toBe(7);
    expect(profile.columnCount).toBe(2);
    expect(profile.nullCellCount).toBe(1);
    expect(profile.duplicateRowCount).toBe(1);

    const run = executePipelineLocally(
      "pipe-1",
      "Test_Dataset",
      rawRows,
      DEFAULT_PIPELINE_STEPS.map((s) => ({ ...s, params: { ...s.params } })),
    );
    expect(run.status).toBe("SUCCESS");
    expect(run.rawRowCount).toBe(7);
    expect(run.cleanRowCount).toBeLessThan(7);
    expect(run.stepMetrics).toHaveLength(5); // RAW_INPUT + 4 steps
    expect(run.cleanRows.every((r) => r.doanh_thu !== null)).toBe(true);
    expect(run.cleanRows.some((r) => r.vung === "Mien Bac")).toBe(true);
  });

  it("provides all 4 SQL quick templates (SELECT, GROUP BY, UPDATE, DELETE)", () => {
    const ids = SQL_QUICK_TEMPLATES.map((t) => t.id);
    expect(ids).toEqual(["SELECT", "GROUP_BY", "UPDATE", "DELETE"]);
    const cols = [
      { name: "vung", dataType: "STRING", nullable: false },
      { name: "doanh_thu", dataType: "NUMBER", nullable: true },
    ];
    expect(SQL_QUICK_TEMPLATES[0].buildSql("sales", cols)).toContain("SELECT * FROM sales LIMIT 50;");
    expect(SQL_QUICK_TEMPLATES[1].buildSql("sales", cols)).toContain("GROUP BY vung");
    expect(SQL_QUICK_TEMPLATES[2].buildSql("sales", cols)).toContain("UPDATE sales");
    expect(SQL_QUICK_TEMPLATES[3].buildSql("sales", cols)).toContain("DELETE FROM sales");
  });

  it("exposes notificationService methods cleanly", () => {
    expect(typeof notificationService.list).toBe("function");
    expect(typeof notificationService.getUnreadCount).toBe("function");
    expect(typeof notificationService.markAsRead).toBe("function");
    expect(typeof notificationService.markAllAsRead).toBe("function");
  });
});
