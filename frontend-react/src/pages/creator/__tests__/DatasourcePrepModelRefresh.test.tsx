import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import ConnectDataPage from "../ConnectDataPage";
import DataPrepPage from "../DataPrepPage";
import DataModelPage from "../DataModelPage";
import DataSourcesPage from "../DataSourcesPage";
import { datasourceService } from "../../../services/datasource.service";
import { prepService } from "../../../services/prep.service";
import { buildValidXlsxBlob } from "../../../utils/excel-parser";

const mockNavigate = vi.fn();

vi.mock("react-router", async () => {
  const actual = await vi.importActual<typeof import("react-router")>("react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../../../services/datasource.service", () => ({
  datasourceService: {
    listConnectors: vi.fn(),
    testConnection: vi.fn(),
    create: vi.fn(),
    uploadFile: vi.fn(),
    list: vi.fn(),
    getById: vi.fn(),
    updateMode: vi.fn(),
    updateSchedule: vi.fn(),
    triggerRefresh: vi.fn(),
    listRefreshRuns: vi.fn(),
    updateConnection: vi.fn(),
    listDependents: vi.fn(),
    getModel: vi.fn(),
    saveModel: vi.fn(),
    suggestRelationships: vi.fn(),
    previewModel: vi.fn(),
  },
}));

vi.mock("../../../services/prep.service", () => ({
  prepService: {
    getFlow: vi.fn(),
    createFlow: vi.fn(),
    updateFlow: vi.fn(),
    previewFlow: vi.fn(),
    runFlow: vi.fn(),
    listRuns: vi.fn(),
  },
}));

describe("Datasource, Prep, Model & Refresh (UC11, UC12, UC13, UC14)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prepService.getFlow).mockResolvedValue({
      id: "flow-1",
      datasourceId: "ds-1",
      outputDatasourceId: null,
      name: "Luồng mẫu",
      description: null,
      steps: [],
      lineage: [],
      ownerId: "u1",
      published: true,
      createdAt: "2026-10-31T09:00:00Z",
      updatedAt: "2026-10-31T09:00:00Z",
    });
    vi.mocked(prepService.previewFlow).mockResolvedValue({
      stepIndex: 0,
      inputRowCount: 100,
      rowCount: 100,
      duplicateRowCount: 0,
      replacedNullsCount: 0,
      profile: [],
      lineage: [],
      rows: [],
    });
  });

  it("UC11: displays ERR-DAT-02 driver download link on missing driver and navigates to model on create", async () => {
    vi.mocked(datasourceService.testConnection).mockRejectedValueOnce(
      Object.assign(new Error("Chưa cài đặt trình điều khiển cho nguồn dữ liệu này."), {
        code: "ERR-DAT-02",
        details: {
          driverDownloadUrl: "https://davs.edu.vn/drivers/postgresql",
        },
      }),
    );

    render(
      <MemoryRouter>
        <ConnectDataPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Tiếp tục/i }));
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra kết nối/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("ERR-DAT-02");
    expect(screen.getByRole("link", { name: /Tải trình điều khiển/i })).toHaveAttribute(
      "href",
      "https://davs.edu.vn/drivers/postgresql",
    );

    vi.mocked(datasourceService.testConnection).mockResolvedValueOnce({
      success: true,
      message: "Kết nối thành công",
      estimatedRowCount: 1500000,
      suggestedMode: "EXTRACT",
      tables: [
        {
          tableName: "DonHang",
          schemaName: "public",
          rowCount: 1500000,
          suggestedMode: "EXTRACT",
          columns: [],
          previewRows: [
            {
              order_id: "DH-1",
              order_date: "01/01/2026",
              region: "Miền Bắc",
              sales: 82000000,
            },
          ],
        },
      ],
    });
    vi.mocked(datasourceService.create).mockResolvedValueOnce({
      id: "ds-999",
      projectId: "proj-1",
      name: "Doanh số_2026",
      description: null,
      connectorType: "POSTGRESQL",
      mode: "EXTRACT",
      suggestedMode: "EXTRACT",
      status: "CONNECTED",
      ownerId: "u1",
      fileName: null,
      rowCount: 1500000,
      certified: false,
      qualityWarning: null,
      sensitivity: null,
      dependentWorkbooksCount: 0,
      connection: null,
      schedule: null,
      lastRefreshedAt: null,
      createdAt: "2026-10-31T09:00:00Z",
      updatedAt: "2026-10-31T09:00:00Z",
    });

    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra kết nối/i }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Kết nối thành công/i })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("button", { name: /Tiếp tục/i }));
    expect(screen.getByText(/Được khuyến nghị/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Kết nối" }));
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/datasources/ds-999/model");
    });
  });

  it("UC12: supports local Undo/Redo stack and marks invalid step in red (ERR-DAT-05)", async () => {
    vi.mocked(prepService.getFlow).mockRejectedValueOnce(new Error("no flow"));

    render(
      <MemoryRouter>
        <DataPrepPage />
      </MemoryRouter>,
    );

    const undoBtn = screen.getByRole("button", { name: "Hoàn tác" });
    expect(undoBtn).toBeDisabled();

    const addAfterFilterBtn = screen.getByLabelText("Thêm bước sau Lọc");
    fireEvent.click(addAfterFilterBtn);

    expect(undoBtn).toBeEnabled();
    fireEvent.click(undoBtn);

    const redoBtn = screen.getByRole("button", { name: "Làm lại" });
    expect(redoBtn).toBeEnabled();

    const conditionInput = screen.getByLabelText("Điều kiện hoặc giá trị thay");
    fireEvent.change(conditionInput, {
      target: { value: "INVALID SYNTAX_ERROR" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Áp dụng bước/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("ERR-DAT-05");
  });

  it("UC13: warns ERR-DAT-06 on key type mismatch and updates pill color when switching Dimension/Measure", async () => {
    vi.mocked(datasourceService.getModel).mockRejectedValueOnce(new Error("offline"));

    render(
      <MemoryRouter>
        <DataModelPage />
      </MemoryRouter>,
    );

    const rightKeySelect = screen.getByLabelText("Kiểu khóa phải");
    fireEvent.change(rightKeySelect, { target: { value: "NUMBER" } });

    expect(await screen.findByRole("alert")).toHaveTextContent("ERR-DAT-06");

    const roleSelect = screen.getByLabelText("Vai trò Ngày đặt hàng");
    const pill = screen.getByTestId("pill-0");
    expect(pill).toHaveStyle({ color: "#2563EB" });

    fireEvent.change(roleSelect, { target: { value: "MEASURE" } });
    expect(pill).toHaveStyle({ color: "#16A34A" });
  });

  it("UC14: shows failure warning banner (BUS-DAT-11) and lists dependent workbooks before editing connection ([5a])", async () => {
    vi.mocked(datasourceService.list).mockResolvedValueOnce([
      {
        id: "ds-1",
        name: "Doanh số_2026",
        description: null,
        connectorType: "POSTGRESQL",
        mode: "EXTRACT",
        suggestedMode: "EXTRACT",
        status: "FAILED",
        ownerId: "u1",
        projectId: "proj-1",
        fileName: null,
        rowCount: 1204330,
        certified: true,
        qualityWarning: null,
        sensitivity: null,
        dependentWorkbooksCount: 1,
        connection: null,
        schedule: null,
        lastRefreshedAt: "2026-10-31T09:00:00Z",
        createdAt: "2026-10-31T09:00:00Z",
        updatedAt: "2026-10-31T09:00:00Z",
      },
    ]);
    vi.mocked(datasourceService.listDependents).mockResolvedValueOnce([
      {
        id: "wb-10",
        name: "Workbook Doanh thu Chiến lược",
        status: "PUBLISHED",
        projectId: "proj-1",
        ownerId: "u1",
        updatedAt: "2026-10-31T09:00:00Z",
      },
    ]);

    render(
      <MemoryRouter>
        <DataSourcesPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Lịch sẽ tạm dừng sau lần thất bại tiếp theo/i),
    ).toBeInTheDocument();

    const editConnBtn = screen.getByLabelText("Sửa kết nối Doanh số_2026");
    fireEvent.click(editConnBtn);

    expect(await screen.findByText(/Workbook Doanh thu Chiến lược/i)).toBeInTheDocument();
  });

  it("UC11: displays file input (not host input) for Excel connector and uploads .xlsx file", async () => {
    const xlsxBlob = buildValidXlsxBlob(
      "DoanhThu",
      ["Ma_DH", "Khu_Vuc", "Doanh_So"],
      [
        ["DH-01", "Miền Bắc", 150],
        ["DH-02", "Miền Nam", 230],
      ],
    );
    const xlsxFile = new File([xlsxBlob], "doanh_thu_2026.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    vi.mocked(datasourceService.uploadFile).mockResolvedValueOnce({
      id: "ds-xlsx-1",
      projectId: "proj-1",
      name: "doanh_thu_2026",
      description: null,
      connectorType: "EXCEL",
      mode: "EXTRACT",
      suggestedMode: "EXTRACT",
      status: "ACTIVE",
      ownerId: "u1",
      fileName: "doanh_thu_2026.xlsx",
      rowCount: 2,
      certified: false,
      qualityWarning: null,
      sensitivity: null,
      dependentWorkbooksCount: 0,
      connection: null,
      schedule: null,
      lastRefreshedAt: null,
      createdAt: "2026-12-05T07:00:00Z",
      updatedAt: "2026-12-05T07:00:00Z",
    });

    const { container } = render(
      <MemoryRouter>
        <ConnectDataPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Excel" }));
    fireEvent.click(screen.getByRole("button", { name: /Tiếp tục/i }));

    expect(screen.queryByLabelText("Máy chủ / Đường dẫn")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Chọn tệp/i })).toBeInTheDocument();

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();
    expect(fileInput.accept).toBe(".xlsx,.xls,.csv,.txt");

    const nextBtn = screen.getByRole("button", { name: /Tiếp tục/i });
    expect(nextBtn).toBeDisabled();

    fireEvent.change(fileInput, { target: { files: [xlsxFile] } });

    await waitFor(() => {
      expect(screen.getByText("doanh_thu_2026.xlsx")).toBeInTheDocument();
      expect(screen.getByText(/Tệp hợp lệ/)).toBeInTheDocument();
      expect(nextBtn).toBeEnabled();
    });

    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(screen.getByText("Ma_DH")).toBeInTheDocument();
      expect(screen.getByText("DH-01")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Kết nối" }));

    await waitFor(() => {
      expect(datasourceService.uploadFile).toHaveBeenCalledWith(
        xlsxFile,
        expect.objectContaining({
          name: "doanh_thu_2026",
          connectorType: "EXCEL",
          mode: "EXTRACT",
        }),
      );
      expect(mockNavigate).toHaveBeenCalledWith("/datasources/ds-xlsx-1/model");
    });
  });

  it("VAL-DAT-08: validates extensions and 500MB limit under CSV connector and accepts .txt files", async () => {
    const { container } = render(
      <MemoryRouter>
        <ConnectDataPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "CSV" }));
    fireEvent.click(screen.getByRole("button", { name: /Tiếp tục/i }));

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();

    const badFile = new File(["{}"], "config.json", { type: "application/json" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });

    expect(await screen.findByRole("alert")).toHaveTextContent("ERR-DAT-04");
    expect(screen.getByRole("button", { name: /Tiếp tục/i })).toBeDisabled();

    const oversizedFile = new File(["a,b\n1,2\n"], "too_big.csv", { type: "text/csv" });
    Object.defineProperty(oversizedFile, "size", { value: 500 * 1024 * 1024 + 1 });
    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });

    expect(await screen.findByRole("alert")).toHaveTextContent("500 MB");
    expect(screen.getByRole("button", { name: /Tiếp tục/i })).toBeDisabled();

    const txtFile = new File(["Ma\tGiaTri\nA1\t100\n"], "dulieu.txt", { type: "text/plain" });
    vi.mocked(datasourceService.uploadFile).mockResolvedValueOnce({
      id: "ds-txt-1",
      projectId: "proj-1",
      name: "dulieu",
      description: null,
      connectorType: "CSV",
      mode: "EXTRACT",
      suggestedMode: "EXTRACT",
      status: "ACTIVE",
      ownerId: "u1",
      fileName: "dulieu.txt",
      rowCount: 1,
      certified: false,
      qualityWarning: null,
      sensitivity: null,
      dependentWorkbooksCount: 0,
      connection: null,
      schedule: null,
      lastRefreshedAt: null,
      createdAt: "2026-12-05T07:00:00Z",
      updatedAt: "2026-12-05T07:00:00Z",
    });

    fireEvent.change(fileInput, { target: { files: [txtFile] } });

    await waitFor(() => {
      expect(screen.getByText("dulieu.txt")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Tiếp tục/i })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole("button", { name: /Tiếp tục/i }));
    fireEvent.click(screen.getByRole("button", { name: "Kết nối" }));

    await waitFor(() => {
      expect(datasourceService.uploadFile).toHaveBeenCalledWith(
        txtFile,
        expect.objectContaining({
          name: "dulieu",
          connectorType: "CSV",
        }),
      );
      expect(mockNavigate).toHaveBeenCalledWith("/datasources/ds-txt-1/model");
    });
  });
});
