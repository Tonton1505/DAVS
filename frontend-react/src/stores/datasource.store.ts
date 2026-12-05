import { create } from "zustand";
import type { DataSource } from "../common/constants/types";
import { datasourceService } from "../services/datasource.service";
import { formatApiErrorMessage } from "../utils/semantic-types";

type State = {
  items: DataSource[];
  loading: boolean;
  error: string | null;
  load: () => Promise<void>;
};

export const useDatasourceStore = create<State>((set) => ({
  items: [],
  loading: false,
  error: null,
  load: async () => {
    set({ loading: true, error: null });
    try {
      const list = await datasourceService.list();
      const mapped: DataSource[] = list.map((d) => ({
        id: d.id,
        name: d.name,
        type: d.connectorType,
        mode: d.mode === "EXTRACT" ? "Extract" : "Live",
        suggestedMode: d.suggestedMode,
        refreshed: d.lastRefreshedAt
          ? new Date(d.lastRefreshedAt).toLocaleString("vi-VN")
          : "Chưa làm mới",
        status:
          d.status === "FAILED"
            ? "Thất bại"
            : d.status === "PAUSED"
              ? "Tạm dừng"
              : d.status === "REFRESHING"
                ? "Đang chạy"
                : "Thành công",
        workbooks: d.dependentWorkbooksCount ?? 0,
        rowCount: d.rowCount,
        certified: Boolean(d.certified),
        qualityWarning: d.qualityWarning ?? null,
        sensitivity: d.sensitivity ?? null,
        connection: d.connection ?? null,
        schedule: d.schedule ?? null,
      }));
      set({ items: mapped, loading: false, error: null });
    } catch (err) {
      set({
        items: [],
        loading: false,
        error: formatApiErrorMessage(err, "Không thể tải danh sách nguồn dữ liệu").message,
      });
    }
  },
}));
