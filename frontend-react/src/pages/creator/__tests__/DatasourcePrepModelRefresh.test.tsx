import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import ConnectDataPage from "../ConnectDataPage";
import DataPrepPage from "../DataPrepPage";
import DataModelPage from "../DataModelPage";
import DataSourcesPage from "../DataSourcesPage";
import { datasourceService } from "../../../services/datasource.service";
import { labelService } from "../../../services/label.service";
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
    listTables: vi.fn(),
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
    listFlows: vi.fn(),
    getFlow: vi.fn(),
    createFlow: vi.fn(),
    updateFlow: vi.fn(),
    previewFlow: vi.fn(),
    runFlow: vi.fn(),
    listRuns: vi.fn(),
  },
}));

vi.mock("../../../services/label.service", () => ({
  labelService: {
    listLabelsForTarget: vi.fn(),
  },
}));

describe("Datasource, Prep, Model & Refresh (UC11, UC12, UC13, UC14)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(labelService.listLabelsForTarget).mockResolvedValue([]);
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

  it("DataSourcesPage provides navigation buttons to /prep and /model", async () => {
    vi.mocked(datasourceService.list).mockResolvedValueOnce([
      {
        id: "ds-nav-1",
        name: "BanHang_2026",
        description: null,
        connectorType: "POSTGRESQL",
        mode: "EXTRACT",
        suggestedMode: "EXTRACT",
        status: "ACTIVE",
        ownerId: "u1",
        projectId: "proj-1",
        fileName: null,
        rowCount: 1000,
        certified: true,
        qualityWarning: null,
        sensitivity: null,
        dependentWorkbooksCount: 0,
        connection: null,
        schedule: null,
        lastRefreshedAt: "2026-10-31T09:00:00Z",
        createdAt: "2026-10-31T09:00:00Z",
        updatedAt: "2026-10-31T09:00:00Z",
      },
    ]);

    render(
      <MemoryRouter>
        <DataSourcesPage />
      </MemoryRouter>,
    );

    const prepBtn = await screen.findByRole("button", { name: /Chuẩn bị dữ liệu BanHang_2026/i });
    const modelBtn = screen.getByRole("button", { name: /Mô hình hóa BanHang_2026/i });

    fireEvent.click(prepBtn);
    expect(mockNavigate).toHaveBeenCalledWith("/datasources/ds-nav-1/prep");

    fireEvent.click(modelBtn);
    expect(mockNavigate).toHaveBeenCalledWith("/datasources/ds-nav-1/model");
  });

  it("UC12 JOIN & Errors: configures secondary table/join keys, reports ERR-DAT-06, and surfaces real run failure ERR-DAT-05", async () => {
    vi.mocked(prepService.listFlows).mockResolvedValueOnce([]);
    vi.mocked(prepService.getFlow).mockRejectedValueOnce(new Error("no flow"));
    vi.mocked(datasourceService.getById).mockResolvedValueOnce({
      id: "ds-prep-1",
      name: "Orders_DB",
      description: null,
      connectorType: "POSTGRESQL",
      mode: "LIVE",
      suggestedMode: "LIVE",
      status: "ACTIVE",
      ownerId: "u1",
      projectId: "proj-1",
      fileName: null,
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
    vi.mocked(datasourceService.listTables).mockResolvedValue([
      {
        tableName: "DonHang",
        schemaName: "public",
        rowCount: 2,
        suggestedMode: "LIVE",
        columns: [
          { name: "Ma_KH", dataType: "STRING", defaultRole: "DIMENSION" },
          { name: "Doanh_So", dataType: "NUMBER", defaultRole: "MEASURE" },
        ],
        previewRows: [{ Ma_KH: "KH01", Doanh_So: 500000 }],
      },
      {
        tableName: "KhachHang",
        schemaName: "public",
        rowCount: 2,
        suggestedMode: "LIVE",
        columns: [
          { name: "Ma_KH", dataType: "STRING", defaultRole: "DIMENSION" },
          { name: "Ten_KH", dataType: "STRING", defaultRole: "DIMENSION" },
        ],
        previewRows: [{ Ma_KH: "KH01", Ten_KH: "Công ty A" }],
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/datasources/ds-prep-1/prep"]}>
        <Routes>
          <Route path="/datasources/:id/prep" element={<DataPrepPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const stepTypeSelect = await screen.findByLabelText("Loại bước");
    fireEvent.change(stepTypeSelect, { target: { value: "JOIN" } });

    const secondTableSelect = await screen.findByLabelText("Bảng thứ 2");
    await waitFor(() => {
      expect(secondTableSelect.querySelectorAll("option").length).toBeGreaterThan(1);
    });
    fireEvent.change(secondTableSelect, { target: { value: "KhachHang" } });

    fireEvent.change(screen.getByLabelText("Khóa bảng trái"), { target: { value: "Ma_KH" } });
    fireEvent.change(screen.getByLabelText("Khóa bảng phải"), { target: { value: "Ma_KH" } });
    fireEvent.change(screen.getByLabelText("Kiểu khóa phải"), { target: { value: "NUMBER" } });

    fireEvent.click(screen.getByRole("button", { name: /Áp dụng bước/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ERR-DAT-06");

    // Fix join key type match, then verify run failure surfaces ERR-DAT-05 instead of fake success
    fireEvent.change(screen.getByLabelText("Kiểu khóa phải"), { target: { value: "STRING" } });
    fireEvent.click(screen.getByRole("button", { name: /Áp dụng bước/i }));

    vi.mocked(prepService.createFlow).mockResolvedValueOnce({
      id: "flow-real-1",
      datasourceId: "ds-prep-1",
      outputDatasourceId: null,
      name: "Chuẩn hóa",
      description: null,
      steps: [],
      lineage: [],
      ownerId: "u1",
      published: false,
      createdAt: "2026-12-05T07:00:00Z",
      updatedAt: "2026-12-05T07:00:00Z",
    });
    vi.mocked(prepService.runFlow).mockResolvedValueOnce({
      runId: "run-err-1",
      flowId: "flow-real-1",
      jobId: "job-1",
      status: "FAILED",
      inputRows: 2,
      outputRows: 0,
      removedDuplicates: 0,
      replacedNulls: 0,
      lineage: [],
      errorCode: "ERR-DAT-05",
      errorMessage: "Làm mới dữ liệu thất bại. Dữ liệu trước đó được giữ nguyên.",
      startedAt: "2026-12-05T07:00:00Z",
      finishedAt: "2026-12-05T07:00:05Z",
    });

    fireEvent.click(screen.getByRole("button", { name: /Chạy luồng/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ERR-DAT-05");
    expect(screen.queryByText(/Đã xử lý 1\.204\.330 dòng/i)).not.toBeInTheDocument();
  });

  it("UC13 & VAL-DAT-17: adds real table on canvas, supports all 6 data types including Boolean and Geographic, and propagates save errors", async () => {
    vi.mocked(datasourceService.getModel).mockResolvedValueOnce({
      datasourceId: "ds-model-1",
      datasourceName: "Kho_BanHang",
      tables: [
        {
          id: "DonHang",
          tableName: "DonHang",
          schemaName: "public",
          datasourceId: "ds-model-1",
          columns: ["Ma_SP", "Dang_Kich_Hoat", "Tinh_Thanh"],
        },
      ],
      relationships: [],
      fields: [
        {
          name: "Ma_SP",
          alias: "Mã SP",
          sourceTable: "DonHang",
          dataType: "String",
          role: "DIMENSION",
          defaultAggregation: "NONE",
          hidden: false,
        },
        {
          name: "Dang_Kich_Hoat",
          alias: "Đang kích hoạt",
          sourceTable: "DonHang",
          dataType: "Boolean",
          role: "DIMENSION",
          defaultAggregation: "NONE",
          hidden: false,
        },
        {
          name: "Tinh_Thanh",
          alias: "Tỉnh thành",
          sourceTable: "DonHang",
          dataType: "Geographic",
          role: "DIMENSION",
          defaultAggregation: "NONE",
          hidden: false,
        },
      ],
      suggestedRelationships: [],
      updatedAt: "2026-12-05T07:00:00Z",
    });
    vi.mocked(datasourceService.list).mockResolvedValueOnce([
      {
        id: "ds-model-1",
        name: "Kho_BanHang",
        description: null,
        connectorType: "POSTGRESQL",
        mode: "LIVE",
        suggestedMode: "LIVE",
        status: "ACTIVE",
        ownerId: "u1",
        projectId: "proj-1",
        fileName: null,
        rowCount: 50,
        certified: false,
        qualityWarning: null,
        sensitivity: null,
        dependentWorkbooksCount: 0,
        connection: null,
        schedule: null,
        lastRefreshedAt: null,
        createdAt: "2026-12-05T07:00:00Z",
        updatedAt: "2026-12-05T07:00:00Z",
      },
    ]);
    vi.mocked(datasourceService.listTables).mockResolvedValueOnce([
      {
        tableName: "DonHang",
        schemaName: "public",
        rowCount: 50,
        suggestedMode: "LIVE",
        columns: [
          { name: "Ma_SP", dataType: "String", defaultRole: "DIMENSION" },
          { name: "Dang_Kich_Hoat", dataType: "Boolean", defaultRole: "DIMENSION" },
          { name: "Tinh_Thanh", dataType: "Geographic", defaultRole: "DIMENSION" },
        ],
        previewRows: [],
      },
      {
        tableName: "SanPham",
        schemaName: "public",
        rowCount: 20,
        suggestedMode: "LIVE",
        columns: [
          { name: "Ma_SP", dataType: "String", defaultRole: "DIMENSION" },
          { name: "Ten_SP", dataType: "String", defaultRole: "DIMENSION" },
        ],
        previewRows: [],
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/datasources/ds-model-1/model"]}>
        <Routes>
          <Route path="/datasources/:id/model" element={<DataModelPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const typeSelect = (await screen.findByLabelText(
      "Kiểu dữ liệu Đang kích hoạt",
    )) as HTMLSelectElement;
    const optionValues = Array.from(typeSelect.options).map((o) => o.value);
    expect(optionValues).toEqual(["STRING", "NUMBER", "DATE", "DATETIME", "BOOLEAN", "GEOGRAPHIC"]);
    expect(typeSelect.value).toBe("BOOLEAN");
    expect((screen.getByLabelText("Kiểu dữ liệu Tỉnh thành") as HTMLSelectElement).value).toBe(
      "GEOGRAPHIC",
    );

    // Click "+ Thêm bảng" button -> opens real dialog listing SanPham -> add onto canvas
    fireEvent.click(screen.getByRole("button", { name: /^Thêm bảng$/i }));
    const addSanPhamBtns = await screen.findAllByRole("button", { name: /Thêm vào mô hình/i });
    const enabledAddBtn = addSanPhamBtns.find((btn) => !(btn as HTMLButtonElement).disabled);
    expect(enabledAddBtn).toBeDefined();
    fireEvent.click(enabledAddBtn!);

    await waitFor(() => {
      expect(screen.getByTestId("model-canvas")).toHaveTextContent("SanPham");
      expect(screen.getByLabelText("Kiểu dữ liệu Ten_SP")).toBeInTheDocument();
    });

    // Save model propagates real tables and surfaces real backend error on failure
    vi.mocked(datasourceService.saveModel).mockRejectedValueOnce({
      response: {
        data: {
          code: "ERR-DAT-06",
          message: "Hai trường quan hệ khác kiểu dữ liệu.",
        },
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /Lưu mô hình/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ERR-DAT-06");
  });

  it("UC14 [3b] & VAL-DAT-19: confirms performance impact before Extract->Live switch, supports HOURLY frequency, and renders real labels", async () => {
    vi.mocked(datasourceService.list).mockResolvedValue([
      {
        id: "ds-extract-1",
        name: "Kho_Lon",
        description: null,
        connectorType: "POSTGRESQL",
        mode: "EXTRACT",
        suggestedMode: "EXTRACT",
        status: "ACTIVE",
        ownerId: "u1",
        projectId: "proj-1",
        fileName: null,
        rowCount: 1500000,
        certified: false,
        qualityWarning: "Dữ liệu chưa kiểm định",
        sensitivity: "Nội bộ",
        dependentWorkbooksCount: 1,
        connection: {
          host: "db.local",
          port: 5432,
          databaseName: "sales",
          schemaName: "public",
          username: "reader",
          hasPassword: true,
        },
        schedule: {
          frequency: "HOURLY",
          runTime: "01:15",
          timezone: "Asia/Ho_Chi_Minh",
          refreshType: "FULL",
          incrementalColumn: null,
          alertEmails: "ops@davs.local",
          enabled: true,
          paused: false,
          consecutiveFailures: 0,
          nextRunAt: null,
        },
        lastRefreshedAt: "2026-12-05T07:00:00Z",
        createdAt: "2026-12-05T07:00:00Z",
        updatedAt: "2026-12-05T07:00:00Z",
      },
      {
        id: "ds-plain-2",
        name: "Tep_Thuong",
        description: null,
        connectorType: "CSV",
        mode: "LIVE",
        suggestedMode: "LIVE",
        status: "ACTIVE",
        ownerId: "u1",
        projectId: "proj-1",
        fileName: "a.csv",
        rowCount: 10,
        certified: false,
        qualityWarning: null,
        sensitivity: null,
        dependentWorkbooksCount: 0,
        connection: null,
        schedule: null,
        lastRefreshedAt: null,
        createdAt: "2026-12-05T07:00:00Z",
        updatedAt: "2026-12-05T07:00:00Z",
      },
    ]);
    vi.mocked(labelService.listLabelsForTarget).mockImplementation(async (_type, id) => {
      if (id === "ds-extract-1") {
        return [
          {
            id: "lbl-1",
            categoryId: "cat-1",
            categoryName: "Phân loại",
            value: "Tài chính",
            description: null,
            isWarning: false,
            assignedCount: 1,
            createdBy: null,
            createdAt: "2026-12-05T07:00:00Z",
            updatedAt: "2026-12-05T07:00:00Z",
          },
        ];
      }
      return [];
    });
    vi.mocked(datasourceService.listDependents).mockResolvedValueOnce([
      {
        id: "wb-101",
        name: "Dashboard BanHang",
        projectId: "proj-1",
        ownerId: "u1",
        status: "PUBLISHED",
        updatedAt: "2026-12-05T07:00:00Z",
      },
    ]);

    render(
      <MemoryRouter>
        <DataSourcesPage />
      </MemoryRouter>,
    );

    // Labels column renders real labels instead of hardcoded "Đã chứng nhận" for all rows
    expect(await screen.findByText("Dữ liệu chưa kiểm định")).toBeInTheDocument();
    expect(screen.getByText("Nội bộ")).toBeInTheDocument();
    expect(await screen.findByText("Phân loại: Tài chính")).toBeInTheDocument();
    expect(screen.getByText("Chưa gắn nhãn")).toBeInTheDocument();
    expect(screen.queryByText("Đã chứng nhận")).not.toBeInTheDocument();

    // Clicking Extract does NOT switch directly to LIVE; shows performance warning + dependents confirmation
    fireEvent.click(screen.getByRole("button", { name: /Chuyển chế độ Kho_Lon \(Extract\)/i }));
    expect(datasourceService.updateMode).not.toHaveBeenCalled();
    expect(await screen.findByText(/Cảnh báo hiệu năng \(UC14 \[3b\]\)/i)).toBeInTheDocument();
    expect(await screen.findByText(/Dashboard BanHang/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(datasourceService.updateMode).not.toHaveBeenCalled();

    // Confirming switch triggers updateMode("ds-extract-1", "LIVE")
    vi.mocked(datasourceService.listDependents).mockResolvedValueOnce([]);
    vi.mocked(datasourceService.updateMode).mockResolvedValueOnce(
      {} as Awaited<ReturnType<typeof datasourceService.updateMode>>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Chuyển chế độ Kho_Lon \(Extract\)/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Xác nhận chuyển sang Live/i }));

    await waitFor(() => {
      expect(datasourceService.updateMode).toHaveBeenCalledWith("ds-extract-1", "LIVE");
    });

    // VAL-DAT-19: Frequency select supports all 4 values including HOURLY
    fireEvent.click(screen.getByRole("button", { name: /Đặt lịch làm mới Kho_Lon/i }));
    const freqSelect = (await screen.findByLabelText("Tần suất")) as HTMLSelectElement;
    expect(Array.from(freqSelect.options).map((o) => o.value)).toEqual([
      "HOURLY",
      "DAILY",
      "WEEKLY",
      "MONTHLY",
    ]);
    expect(freqSelect.value).toBe("HOURLY");

    vi.mocked(datasourceService.updateSchedule).mockResolvedValueOnce(
      {} as Awaited<ReturnType<typeof datasourceService.updateSchedule>>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Lưu lịch/i }));
    await waitFor(() => {
      expect(datasourceService.updateSchedule).toHaveBeenCalledWith(
        "ds-extract-1",
        expect.objectContaining({ frequency: "HOURLY" }),
      );
    });
  });

  it("DataSourcesPage surfaces real API errors instead of swallowing failures into fake success or mock data", async () => {
    vi.mocked(datasourceService.list).mockResolvedValueOnce([
      {
        id: "ds-err-1",
        name: "Nguon_Loi",
        description: null,
        connectorType: "POSTGRESQL",
        mode: "EXTRACT",
        suggestedMode: "EXTRACT",
        status: "ACTIVE",
        ownerId: "u1",
        projectId: "proj-1",
        fileName: null,
        rowCount: 100,
        certified: false,
        qualityWarning: null,
        sensitivity: null,
        dependentWorkbooksCount: 0,
        connection: null,
        schedule: null,
        lastRefreshedAt: null,
        createdAt: "2026-12-05T07:00:00Z",
        updatedAt: "2026-12-05T07:00:00Z",
      },
    ]);

    const { unmount } = render(
      <MemoryRouter>
        <DataSourcesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Nguon_Loi")).toBeInTheDocument();

    vi.mocked(datasourceService.listRefreshRuns).mockRejectedValueOnce({
      response: { data: { code: "ERR-SYS-01", message: "Không thể truy vấn lịch sử chạy." } },
    });
    fireEvent.click(screen.getByRole("button", { name: "Lịch sử" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ERR-SYS-01");
    expect(screen.queryByText(/1\.204\.330 dòng/)).not.toBeInTheDocument();

    // Close history dialog and verify schedule save failure reports ERR-PRJ-02 instead of fake success
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    fireEvent.click(screen.getByRole("button", { name: /Đặt lịch làm mới Nguon_Loi/i }));
    vi.mocked(datasourceService.updateSchedule).mockRejectedValueOnce({
      response: { data: { code: "ERR-PRJ-02", message: "Tần suất không hợp lệ." } },
    });
    fireEvent.click(screen.getByRole("button", { name: /Lưu lịch/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ERR-PRJ-02");

    fireEvent.click(screen.getByRole("button", { name: "Hủy" }));

    // Verify triggerRefresh() rejection displays page-level ERR-DAT-07 error alert
    vi.mocked(datasourceService.triggerRefresh).mockRejectedValueOnce({
      response: { data: { code: "ERR-DAT-07", message: "Máy chủ đích không phản hồi." } },
    });
    fireEvent.click(screen.getByRole("button", { name: "Làm mới" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ERR-DAT-07");

    unmount();

    // Verify list() rejection displays page-level ERR-SYS-01 alert instead of mock fallback rows
    vi.mocked(datasourceService.list).mockRejectedValueOnce({
      response: { data: { code: "ERR-SYS-01", message: "Mất kết nối máy chủ nguồn dữ liệu." } },
    });
    render(
      <MemoryRouter>
        <DataSourcesPage />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("ERR-SYS-01");
    expect(screen.queryByText("Nguon_Loi")).not.toBeInTheDocument();
  });
});
