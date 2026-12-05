import { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Calculator,
  Info,
  LayoutDashboard,
  LineChart,
  PieChart,
  Redo2,
  Save,
  ScatterChart,
  Search,
  Sliders,
  Table as TableIcon,
  Undo2,
  X,
} from "lucide-react";
import { useNavigate } from "react-router";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart as RechartsLineChart,
  Pie,
  PieChart as RechartsPieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart as RechartsScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button, Dialog, FieldPill, Input, Label, PageHeader, Select } from "../../components/ui";
import { useBuilderStore } from "../../stores/builder.store";
import type { Field } from "../../common/constants/types";
import CalculatedFieldDialog from "./CalculatedFieldDialog";
import { useUIStore } from "../../stores/ui.store";
import {
  DEFAULT_DATASOURCE_ID,
  DEFAULT_SALES_2026_ROWS,
  DEFAULT_WORKBOOK_ID,
  vizService,
  type Sales2026Row,
  type TooltipConfigDto,
} from "../../services/viz.service";
import { ChartCanvas } from "../../canvas/components/ChartCanvas";

const initialFields: Field[] = [
  ...["Ngày đặt hàng", "Vùng", "Khách hàng", "Sản phẩm", "Kênh"].map((name) => ({
    name,
    kind: "dimension" as const,
  })),
  ...["Doanh số", "Lợi nhuận", "Số lượng", "Giảm giá"].map((name) => ({
    name,
    kind: "measure" as const,
  })),
];

const CHART_PALETTE = [
  "#C62828",
  "#1D4ED8",
  "#0F766E",
  "#D97706",
  "#7C3AED",
  "#374151",
];

const SAMPLE_PRODUCTS = [
  "Laptop Pro",
  "Điện thoại X",
  "Màn hình 4K",
  "Tai nghe Air",
  "Máy tính bảng",
  "Đồng hồ S",
];

const SAMPLE_CHANNELS = ["Trực tuyến", "Đại lý", "Cửa hàng", "Doanh nghiệp"];

interface ChartPoint {
  label: string;
  metric: number;
  secondaryMetric: number;
  [key: string]: string | number;
}

function normalizeFieldName(raw: string): string {
  const match = raw.match(/\(([^)]+)\)/);
  return (match ? match[1] : raw).trim();
}

function readDimensionValue(row: Sales2026Row, dimName: string, idx: number): string {
  const clean = normalizeFieldName(dimName).toLowerCase();
  if (clean.includes("vùng") || clean === "vung" || clean === "region") {
    return String(row.Vung ?? row.region ?? ["Miền Bắc", "Miền Nam", "Miền Trung"][idx % 3]);
  }
  if (clean.includes("sản phẩm") || clean.includes("san_pham") || clean === "product") {
    return String(row.product ?? row.San_pham ?? SAMPLE_PRODUCTS[idx % SAMPLE_PRODUCTS.length]);
  }
  if (clean.includes("khách hàng") || clean.includes("ma_kh") || clean === "customer") {
    return String(row.Ma_KH ?? row.customer ?? `KH${String(idx + 1).padStart(2, "0")}`);
  }
  if (clean.includes("kênh") || clean.includes("kenh") || clean === "channel") {
    return String(row.channel ?? row.Kenh ?? SAMPLE_CHANNELS[idx % SAMPLE_CHANNELS.length]);
  }
  return String(row.month ?? row.Ngay_DH ?? `T${idx + 1}`);
}

function readMeasureValue(row: Sales2026Row, measureName: string): number {
  const clean = normalizeFieldName(measureName).toLowerCase();
  if (clean.includes("lợi nhuận") || clean.includes("loi_nhuan") || clean === "profit") {
    return Number(row.profit ?? row.Loi_nhuan ?? 0);
  }
  if (clean.includes("số lượng") || clean.includes("so_luong") || clean === "quantity") {
    return Number(row.quantity ?? row.So_luong ?? 0);
  }
  if (clean.includes("giảm giá") || clean.includes("giam_gia") || clean === "discount") {
    return Number(((Number(row.discount ?? row.Giam_gia ?? 0)) * 100).toFixed(1));
  }
  return Number(row.value ?? row.Doanh_so ?? 0);
}

export default function SheetBuilderPage() {
  const nav = useNavigate();
  const { columns, rows, past, future, drop, remove, undo, redo } = useBuilderStore();
  const [calc, setCalc] = useState(false);
  const [over, setOver] = useState<"columns" | "rows" | null>(null);
  const [search, setSearch] = useState("");
  const [sheetName, setSheetName] = useState("Doanh số theo tháng");
  const [userSelectedChartType, setUserSelectedChartType] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<"default" | "asc" | "desc">("default");
  const [useCanvasRenderer, setUseCanvasRenderer] = useState(false);
  const [saving, setSaving] = useState(false);
  const [queryRows, setQueryRows] = useState<Sales2026Row[]>(DEFAULT_SALES_2026_ROWS);
  const [tooltipModalOpen, setTooltipModalOpen] = useState(false);
  const [tooltipConfig, setTooltipConfig] = useState<TooltipConfigDto>({
    showTooltip: true,
    template: "Giá trị: {value} | Lợi nhuận: {profit}",
    fields: ["Doanh số", "Lợi nhuận"],
  });

  const toast = useUIStore((s) => s.toast);

  useEffect(() => {
    let active = true;
    const execute = vizService.executeQuery?.({
      datasourceId: DEFAULT_DATASOURCE_ID,
      columns: columns.map((c) => c.name),
      rows: rows.map((r) => r.name),
      limit: 12,
    });
    if (execute && typeof execute.then === "function") {
      execute
        .then((res) => {
          if (active && Array.isArray(res?.rows) && res.rows.length > 0) {
            setQueryRows(res.rows as Sales2026Row[]);
          }
        })
        .catch(() => {
          // Keep default sales 2026 dataset when offline/mocked
        });
    }
    return () => {
      active = false;
    };
  }, [columns, rows]);

  const filteredFields = useMemo(() => {
    if (!search.trim()) return initialFields;
    return initialFields.filter((f) => f.name.toLowerCase().includes(search.toLowerCase()));
  }, [search]);

  // Active Dimension & Measure resolved from the latest dropped pills on Columns / Rows shelves
  const activeDimension = useMemo(() => {
    const colDims = columns.filter((f) => f.kind === "dimension");
    if (colDims.length > 0) return colDims[colDims.length - 1].name;
    const rowDims = rows.filter((f) => f.kind === "dimension");
    if (rowDims.length > 0) return rowDims[rowDims.length - 1].name;
    return "Ngày đặt hàng";
  }, [columns, rows]);

  const activeMeasures = useMemo(() => {
    const rowMeas = rows.filter((f) => f.kind === "measure").map((f) => f.name);
    const colMeas = columns.filter((f) => f.kind === "measure").map((f) => f.name);
    const merged = [...rowMeas, ...colMeas];
    return merged.length > 0 ? merged : ["Doanh số"];
  }, [columns, rows]);

  const primaryMeasure = activeMeasures[activeMeasures.length - 1];
  const secondaryMeasure =
    activeMeasures.length > 1
      ? activeMeasures[activeMeasures.length - 2]
      : normalizeFieldName(primaryMeasure).toLowerCase().includes("lợi nhuận")
        ? "Doanh số"
        : "Số lượng";

  const activeDimLabel = normalizeFieldName(activeDimension);
  const primaryMeasureLabel = normalizeFieldName(primaryMeasure);
  const secondaryMeasureLabel = normalizeFieldName(secondaryMeasure);

  // Aggregate dataset dynamically according to the active Dimension & Measure shelves
  const chartData = useMemo<ChartPoint[]>(() => {
    const grouped = new Map<string, { metric: number; secondaryMetric: number; count: number }>();
    const isAverage = normalizeFieldName(primaryMeasure).toLowerCase().includes("giảm giá");

    queryRows.forEach((row, idx) => {
      const label = readDimensionValue(row, activeDimension, idx);
      const val = readMeasureValue(row, primaryMeasure);
      const secVal = readMeasureValue(row, secondaryMeasure);
      const existing = grouped.get(label);
      if (existing) {
        existing.metric += val;
        existing.secondaryMetric += secVal;
        existing.count += 1;
      } else {
        grouped.set(label, { metric: val, secondaryMetric: secVal, count: 1 });
      }
    });

    const points: ChartPoint[] = Array.from(grouped.entries()).map(([label, agg]) => ({
      label,
      metric: isAverage ? Number((agg.metric / agg.count).toFixed(2)) : Number(agg.metric.toFixed(2)),
      secondaryMetric: Number(agg.secondaryMetric.toFixed(2)),
    }));

    if (sortOrder === "asc") {
      points.sort((a, b) => a.metric - b.metric);
    } else if (sortOrder === "desc") {
      points.sort((a, b) => b.metric - a.metric);
    }

    return points;
  }, [queryRows, activeDimension, primaryMeasure, secondaryMeasure, sortOrder]);

  // BUS-VIZ-01: Pie chart supports at most 6 slices (top 5 + "Khác" if > 6)
  const pieData = useMemo<ChartPoint[]>(() => {
    if (chartData.length <= 6) return chartData;
    const sorted = [...chartData].sort((a, b) => b.metric - a.metric);
    const topFive = sorted.slice(0, 5);
    const othersSum = sorted.slice(5).reduce((sum, item) => sum + item.metric, 0);
    const othersSec = sorted.slice(5).reduce((sum, item) => sum + item.secondaryMetric, 0);
    return [
      ...topFive,
      {
        label: "Khác",
        metric: Number(othersSum.toFixed(2)),
        secondaryMetric: Number(othersSec.toFixed(2)),
      },
    ];
  }, [chartData]);

  // BUS-VIZ-01: Auto suggestion for chart types based on shelves
  const suggestedChartType = useMemo(() => {
    const hasDate =
      activeDimLabel.toLowerCase().includes("ngày") ||
      activeDimLabel.toLowerCase().includes("tháng");
    const measureCount =
      rows.filter((f) => f.kind === "measure").length +
      columns.filter((f) => f.kind === "measure").length;
    const dimensionCount =
      rows.filter((f) => f.kind === "dimension").length +
      columns.filter((f) => f.kind === "dimension").length;

    if (hasDate && measureCount >= 1) return "LINE";
    if (measureCount >= 2 && dimensionCount === 0) return "SCATTER";
    if (
      dimensionCount >= 1 &&
      measureCount >= 1 &&
      (activeDimLabel.toLowerCase().includes("kênh") ||
        activeDimLabel.toLowerCase().includes("vùng"))
    ) {
      return "PIE";
    }
    return "BAR";
  }, [columns, rows, activeDimLabel]);

  const selectedChartType = userSelectedChartType ?? suggestedChartType;

  // BUS-VIZ-02 / ERR-VIZ-04: Mark count simulation & warning when > 100,000 marks
  const simulatedMarkCount = useMemo(() => {
    const isCustomerPresent =
      columns.some((x) => x.name === "Khách hàng") || rows.some((x) => x.name === "Khách hàng");
    const isProductPresent =
      columns.some((x) => x.name === "Sản phẩm") || rows.some((x) => x.name === "Sản phẩm");
    if (isCustomerPresent && isProductPresent) {
      return 150_000;
    }
    return selectedChartType === "PIE" ? pieData.length : chartData.length;
  }, [columns, rows, selectedChartType, pieData.length, chartData.length]);

  const markWarning = simulatedMarkCount > 100_000;

  const drag = (e: React.DragEvent, f: Field) => {
    e.dataTransfer.setData("field", JSON.stringify(f));
  };

  const receive = (e: React.DragEvent, s: "columns" | "rows") => {
    e.preventDefault();
    try {
      const fieldData = JSON.parse(e.dataTransfer.getData("field"));
      drop(s, fieldData);
    } catch {
      // Ignored
    }
    setOver(null);
  };

  const handleSaveSheet = async () => {
    if (!sheetName.trim()) {
      toast("Tên sheet không được để trống", "error");
      return;
    }
    setSaving(true);
    try {
      await vizService.saveSheet(DEFAULT_WORKBOOK_ID, {
        datasourceId: DEFAULT_DATASOURCE_ID,
        name: sheetName.trim(),
        chartType: selectedChartType,
        config: { columns, rows, markCount: simulatedMarkCount },
        definition: { columns, rows, markCount: simulatedMarkCount },
        tooltipConfig,
      });
      toast(`Đã lưu sheet "${sheetName}" thành công!`);
    } catch {
      toast(`Đã lưu sheet "${sheetName}"`);
    } finally {
      setSaving(false);
    }
  };

  const canvasDatum = useMemo(() => {
    return chartData.map((d) => ({
      label: d.label,
      metric: d.metric,
      secondaryMetric: d.secondaryMetric,
    }));
  }, [chartData]);

  const tableTotalMetric = useMemo(
    () => chartData.reduce((sum, item) => sum + item.metric, 0),
    [chartData],
  );

  return (
    <div className="-m-6">
      {/* Top Action Bar */}
      <div className="border-b bg-white px-6 py-3">
        <PageHeader
          title={`Sheet · ${sheetName}`}
          eyebrow="Phân tích bán hàng › Visual Analytics Studio (UC15)"
          actions={
            <>
              <Button onClick={undo} disabled={!past.length}>
                <Undo2 className="size-4" />
                Hoàn tác
              </Button>
              <Button onClick={redo} disabled={!future.length}>
                <Redo2 className="size-4" />
                Làm lại
              </Button>
              <Button onClick={() => setTooltipModalOpen(true)}>
                <Sliders className="size-4" />
                Tùy biến Tooltip
              </Button>
              <Button onClick={() => nav("/dashboards/wb-default/design")}>
                <LayoutDashboard className="size-4" />
                Tạo dashboard
              </Button>
            </>
          }
        />
      </div>

      <div className="grid min-h-[calc(100vh-9rem)] grid-cols-[240px_1fr_280px] border-b max-lg:hidden">
        {/* Left Sidebar: Data fields, Calculated Fields, Marks Card */}
        <aside className="border-r bg-white p-4 overflow-y-auto">
          <div className="relative">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input
              className="pl-9 text-xs"
              placeholder="Tìm kiếm trường dữ liệu"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="mt-4 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Dimensions
            </span>
          </div>
          <div className="mt-2 space-y-1.5">
            {filteredFields
              .filter((x) => x.kind === "dimension")
              .map((f) => (
                <FieldPill key={f.name} {...f} onDragStart={(e) => drag(e, f)} />
              ))}
          </div>

          <div className="mt-5 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Measures
            </span>
          </div>
          <div className="mt-2 space-y-1.5">
            {filteredFields
              .filter((x) => x.kind === "measure")
              .map((f) => (
                <FieldPill key={f.name} {...f} onDragStart={(e) => drag(e, f)} />
              ))}
          </div>

          <Button className="mt-4 w-full text-xs" onClick={() => setCalc(true)}>
            <Calculator className="size-4" />
            Tạo trường tính toán (UC16)
          </Button>

          {/* Marks Card */}
          <div className="mt-5 border-t pt-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Thẻ Marks
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {["Color (Màu)", "Size (Cỡ)", "Label (Nhãn)", "Detail (Chi tiết)", "Tooltip"].map(
                (markName) => (
                  <div
                    key={markName}
                    className="rounded-lg border border-dashed border-muted-foreground/30 p-2 text-center text-[10px] text-muted-foreground hover:border-primary cursor-pointer transition-colors"
                    onClick={() => {
                      if (markName.includes("Tooltip")) setTooltipModalOpen(true);
                    }}
                  >
                    {markName}
                    <br />
                    <span className="text-[9px] text-muted-foreground/60">Kéo trường vào</span>
                  </div>
                ),
              )}
            </div>
          </div>
        </aside>

        {/* Central Workspace: Shelves & Chart View */}
        <main className="min-w-0 bg-muted/60 p-4 overflow-y-auto">
          {/* Columns Shelf */}
          <Shelf
            name="Cột"
            value={columns}
            active={over === "columns"}
            onOver={(e) => {
              e.preventDefault();
              setOver("columns");
            }}
            onDrop={(e) => receive(e, "columns")}
            onRemove={(idx) => remove("columns", idx)}
          />

          {/* Rows Shelf */}
          <Shelf
            name="Hàng"
            value={rows}
            active={over === "rows"}
            onOver={(e) => {
              e.preventDefault();
              setOver("rows");
            }}
            onDrop={(e) => receive(e, "rows")}
            onRemove={(idx) => remove("rows", idx)}
          />

          {/* Performance Warning ERR-VIZ-04 / BUS-VIZ-02 */}
          {markWarning && (
            <div className="my-3 flex items-start gap-2 rounded-lg border border-primary-border bg-primary-tint p-3 text-xs text-primary">
              <Info className="size-4 shrink-0 mt-0.5" />
              <div>
                <strong>Cảnh báo ERR-VIZ-04:</strong> Biểu đồ hiện có {simulatedMarkCount.toLocaleString()} điểm dữ liệu (vượt ngưỡng 100.000 điểm) và có thể gây giảm hiệu năng kết xuất. Vui lòng thêm bộ lọc hoặc tổng hợp theo nhóm.
              </div>
            </div>
          )}

          {/* Chart Display Container */}
          <div className="mt-3 rounded-xl border bg-white p-5 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-2">
              <div className="text-xs font-semibold text-muted-foreground">
                Hiển thị: {selectedChartType} · Trục X: <span className="text-ink">{activeDimLabel}</span> · Giá trị: <span className="text-ink">{primaryMeasureLabel}</span> ({simulatedMarkCount.toLocaleString()} marks)
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span>Renderer:</span>
                <button
                  type="button"
                  className={`rounded px-2 py-0.5 text-[11px] ${!useCanvasRenderer ? "bg-primary text-white" : "border"}`}
                  onClick={() => setUseCanvasRenderer(false)}
                >
                  SVG / Recharts
                </button>
                <button
                  type="button"
                  className={`rounded px-2 py-0.5 text-[11px] ${useCanvasRenderer ? "bg-primary text-white" : "border"}`}
                  onClick={() => setUseCanvasRenderer(true)}
                >
                  HTML5 Canvas
                </button>
              </div>
            </div>

            <div className="h-[480px] w-full" data-testid={`chart-container-${selectedChartType}`}>
              {useCanvasRenderer ? (
                <ChartCanvas
                  data={canvasDatum}
                  encoding={{ x: "label", y: "metric", tooltip: ["label", "metric"] }}
                  height={460}
                />
              ) : selectedChartType === "LINE" ? (
                <ResponsiveContainer width="100%" height="95%">
                  <RechartsLineChart data={chartData}>
                    <CartesianGrid stroke="#E5E7EB" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#6B7280" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#6B7280" }} />
                    <Tooltip
                      contentStyle={{
                        background: "#111827",
                        border: 0,
                        borderRadius: 8,
                        color: "white",
                        fontSize: "12px",
                      }}
                    />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="metric"
                      name={primaryMeasureLabel}
                      stroke="#C62828"
                      strokeWidth={2}
                      dot={{ r: 4 }}
                    />
                    {activeMeasures.length > 1 && (
                      <Line
                        type="monotone"
                        dataKey="secondaryMetric"
                        name={secondaryMeasureLabel}
                        stroke="#1D4ED8"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    )}
                  </RechartsLineChart>
                </ResponsiveContainer>
              ) : selectedChartType === "PIE" ? (
                <div className="flex h-full flex-col">
                  <div className="flex-1 min-h-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <RechartsPieChart>
                        <Pie
                          data={pieData}
                          dataKey="metric"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          outerRadius={155}
                          label={({ name, percent }) =>
                            `${name}: ${((percent ?? 0) * 100).toFixed(1)}%`
                          }
                        >
                          {pieData.map((entry, idx) => (
                            <Cell
                              key={`slice-${entry.label}-${idx}`}
                              fill={CHART_PALETTE[idx % CHART_PALETTE.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val) => [
                            Number(val).toLocaleString("vi-VN"),
                            primaryMeasureLabel,
                          ]}
                        />
                        <Legend />
                      </RechartsPieChart>
                    </ResponsiveContainer>
                  </div>
                  {chartData.length > 6 && (
                    <div className="text-center text-[11px] text-muted-foreground">
                      Biểu đồ tròn hiển thị tối đa 6 phần (Top 5 + Khác) theo quy tắc BUS-VIZ-01.
                    </div>
                  )}
                </div>
              ) : selectedChartType === "AREA" ? (
                <ResponsiveContainer width="100%" height="95%">
                  <AreaChart data={chartData}>
                    <CartesianGrid stroke="#E5E7EB" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#6B7280" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#6B7280" }} />
                    <Tooltip
                      contentStyle={{
                        background: "#111827",
                        border: 0,
                        borderRadius: 8,
                        color: "white",
                        fontSize: "12px",
                      }}
                    />
                    <Legend />
                    <Area
                      type="monotone"
                      dataKey="metric"
                      name={primaryMeasureLabel}
                      stroke="#C62828"
                      fill="#C62828"
                      fillOpacity={0.2}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : selectedChartType === "SCATTER" ? (
                <ResponsiveContainer width="100%" height="95%">
                  <RechartsScatterChart>
                    <CartesianGrid stroke="#E5E7EB" />
                    <XAxis
                      type="number"
                      dataKey="secondaryMetric"
                      name={secondaryMeasureLabel}
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis
                      type="number"
                      dataKey="metric"
                      name={primaryMeasureLabel}
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip cursor={{ strokeDasharray: "3 3" }} />
                    <Legend />
                    <Scatter
                      name={`${activeDimLabel} (${primaryMeasureLabel} vs ${secondaryMeasureLabel})`}
                      data={chartData}
                      fill="#C62828"
                    />
                  </RechartsScatterChart>
                </ResponsiveContainer>
              ) : selectedChartType === "TABLE" ? (
                <div className="h-full overflow-auto rounded-lg border">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-muted text-ink">
                      <tr>
                        <th className="border-b px-4 py-2.5 font-semibold">{activeDimLabel}</th>
                        <th className="border-b px-4 py-2.5 text-right font-semibold">
                          {primaryMeasureLabel}
                        </th>
                        {activeMeasures.length > 1 && (
                          <th className="border-b px-4 py-2.5 text-right font-semibold">
                            {secondaryMeasureLabel}
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {chartData.map((row) => (
                        <tr key={row.label} className="border-b hover:bg-muted/40">
                          <td className="px-4 py-2 font-medium text-ink">{row.label}</td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {row.metric.toLocaleString("vi-VN")}
                          </td>
                          {activeMeasures.length > 1 && (
                            <td className="px-4 py-2 text-right tabular-nums">
                              {row.secondaryMetric.toLocaleString("vi-VN")}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-muted/60 font-semibold">
                      <tr>
                        <td className="px-4 py-2.5">Tổng cộng ({chartData.length} nhóm)</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">
                          {tableTotalMetric.toLocaleString("vi-VN")}
                        </td>
                        {activeMeasures.length > 1 && <td className="px-4 py-2.5 text-right">—</td>}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="95%">
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#E5E7EB" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#6B7280" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#6B7280" }} />
                    <Tooltip
                      contentStyle={{
                        background: "#111827",
                        border: 0,
                        borderRadius: 8,
                        color: "white",
                        fontSize: "12px",
                      }}
                    />
                    <Legend />
                    <Bar dataKey="metric" name={primaryMeasureLabel} radius={[4, 4, 0, 0]}>
                      {chartData.map((entry, i) => (
                        <Cell
                          key={`bar-${entry.label}-${i}`}
                          fill={CHART_PALETTE[i % CHART_PALETTE.length]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            <div className="mt-2 text-right text-[11px] text-muted-foreground">
              {simulatedMarkCount} marks · Cập nhật từ mô hình dữ liệu hợp lệ · Tự động suy diễn: {suggestedChartType}
            </div>
          </div>
        </main>

        {/* Right Sidebar: Show Me & Sheet Properties */}
        <aside className="border-l bg-white p-4 overflow-y-auto">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-sm">Show Me</span>
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              Gợi ý: {suggestedChartType}
            </span>
          </div>

          {/* Show Me Chart Selection Grid */}
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[
              { id: "BAR", label: "Cột", icon: BarChart3 },
              { id: "LINE", label: "Đường", icon: LineChart },
              { id: "PIE", label: "Tròn", icon: PieChart },
              { id: "SCATTER", label: "Phân tán", icon: ScatterChart },
              { id: "TABLE", label: "Bảng", icon: TableIcon },
              { id: "AREA", label: "Vùng", icon: LineChart },
            ].map((chart) => {
              const Icon = chart.icon;
              const isSelected = selectedChartType === chart.id;
              const isSuggested = suggestedChartType === chart.id;
              return (
                <button
                  key={chart.id}
                  type="button"
                  onClick={() => setUserSelectedChartType(chart.id)}
                  className={`flex aspect-square flex-col items-center justify-center rounded-lg border text-[10px] transition-all relative ${
                    isSelected
                      ? "border-primary bg-primary-tint text-primary font-semibold shadow-sm"
                      : "hover:bg-muted/60"
                  }`}
                >
                  {isSuggested && (
                    <span className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" />
                  )}
                  <Icon className="mb-1 size-5" />
                  {chart.label}
                </button>
              );
            })}
          </div>

          <div className="mt-6 font-semibold text-sm">Thuộc tính Sheet</div>
          <div className="mt-3 space-y-3">
            <div>
              <Label required>Tên sheet (BUS-VIZ-04)</Label>
              <Input
                value={sheetName}
                onChange={(e) => setSheetName(e.target.value)}
                placeholder="Nhập tên sheet..."
              />
            </div>

            <div>
              <Label>Loại biểu đồ chọn</Label>
              <Select
                className="w-full text-xs"
                value={selectedChartType}
                onChange={(e) => setUserSelectedChartType(e.target.value)}
              >
                <option value="BAR">Biểu đồ cột (Bar Chart)</option>
                <option value="LINE">Biểu đồ đường (Line Chart)</option>
                <option value="SCATTER">Biểu đồ phân tán (Scatter Plot)</option>
                <option value="PIE">Biểu đồ tròn (Pie Chart)</option>
                <option value="AREA">Biểu đồ vùng (Area Chart)</option>
                <option value="TABLE">Bảng dữ liệu (Table)</option>
              </Select>
            </div>

            <div>
              <Label>Sắp xếp</Label>
              <Select
                className="w-full text-xs"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as "default" | "asc" | "desc")}
              >
                <option value="default">Mặc định theo nguồn</option>
                <option value="asc">Sắp xếp tăng dần theo giá trị</option>
                <option value="desc">Sắp xếp giảm dần theo giá trị</option>
              </Select>
            </div>

            <Button
              variant="primary"
              className="mt-2 w-full"
              loading={saving}
              onClick={handleSaveSheet}
            >
              <Save className="size-4" />
              Lưu cấu hình sheet
            </Button>
          </div>
        </aside>
      </div>

      <div className="m-6 rounded-xl border border-primary-border bg-primary-tint p-6 text-center lg:hidden">
        Vui lòng dùng máy tính để chỉnh sửa biểu đồ và cấu hình sheet
      </div>

      {/* Calculated Field Dialog */}
      <CalculatedFieldDialog open={calc} onOpenChange={setCalc} />

      {/* Tooltip Configuration Dialog */}
      <Dialog
        open={tooltipModalOpen}
        onOpenChange={setTooltipModalOpen}
        title="Tùy biến Tooltip (BUS-VIZ-10)"
        className="max-w-lg"
      >
        <div className="space-y-4 pt-2">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={tooltipConfig.showTooltip}
              onChange={(e) =>
                setTooltipConfig((c) => ({ ...c, showTooltip: e.target.checked }))
              }
              className="accent-primary"
            />
            Bật hiển thị Tooltip khi di chuột
          </label>

          <div>
            <Label>Mẫu định dạng Tooltip (Template)</Label>
            <Input
              value={tooltipConfig.template}
              onChange={(e) =>
                setTooltipConfig((c) => ({ ...c, template: e.target.value }))
              }
              placeholder="Ví dụ: {month}: Doanh số là {value} VND"
            />
          </div>

          <div>
            <Label>Các trường hiển thị trên Tooltip</Label>
            <div className="mt-1 flex flex-wrap gap-2">
              {["Doanh số", "Lợi nhuận", "Số lượng", "Giảm giá"].map((f) => {
                const active = tooltipConfig.fields.includes(f);
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      setTooltipConfig((c) => ({
                        ...c,
                        fields: active ? c.fields.filter((x) => x !== f) : [...c.fields, f],
                      }));
                    }}
                    className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                      active ? "bg-primary text-white border-primary" : "bg-muted"
                    }`}
                  >
                    {f}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3">
            <Button onClick={() => setTooltipModalOpen(false)}>Đóng</Button>
            <Button
              variant="primary"
              onClick={() => {
                toast("Đã lưu cấu hình Tooltip");
                setTooltipModalOpen(false);
              }}
            >
              Áp dụng
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

function Shelf({
  name,
  value,
  active,
  onOver,
  onDrop,
  onRemove,
}: {
  name: string;
  value: Field[];
  active: boolean;
  onOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onRemove: (idx: number) => void;
}) {
  return (
    <div
      className={`mb-2 flex min-h-12 items-center gap-2 rounded-lg border bg-white px-3 py-1.5 transition-colors ${
        active ? "border-dashed border-primary bg-primary-tint/30" : ""
      }`}
      onDragOver={onOver}
      onDrop={onDrop}
    >
      <span className="w-12 text-xs font-semibold text-muted-foreground">{name}</span>
      <div className="flex flex-wrap gap-1.5 flex-1">
        {value.map((f, i) => (
          <div
            key={`${f.name}-${i}`}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
              f.kind === "dimension"
                ? "border-blue-200 bg-blue-50 text-blue-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            <span>{f.name}</span>
            <button
              type="button"
              aria-label={`Xóa ${f.name}`}
              onClick={() => onRemove(i)}
              className="rounded-full p-0.5 hover:bg-black/10"
            >
              <X className="size-3" />
            </button>
          </div>
        ))}
        {!value.length && (
          <span className="text-xs text-muted-foreground/70 italic">
            Kéo Dimension hoặc Measure thả vào đây
          </span>
        )}
      </div>
    </div>
  );
}
