import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  ArrowUpDown,
  BarChart2,
  BarChart3,
  Calculator,
  Calendar,
  Filter,
  Hash,
  Info,
  LayoutDashboard,
  LineChart,
  PieChart,
  Plus,
  Redo2,
  Save,
  ScatterChart,
  Search,
  Sliders,
  Table as TableIcon,
  Tag,
  TrendingUp,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { Button, Dialog, Input, Label, PageHeader, Select } from "../../components/ui";
import { useBuilderStore, type MarkSlot } from "../../stores/builder.store";
import type { DashboardItem, Field } from "../../common/constants/types";
import CalculatedFieldDialog from "./CalculatedFieldDialog";
import { useUIStore } from "../../stores/ui.store";
import {
  DEFAULT_DATASOURCE_ID,
  DEFAULT_WORKBOOK_ID,
  vizService,
  type CalculatedFieldDto,
  type ParameterDto,
  type TooltipConfigDto,
} from "../../services/viz.service";
import {
  workbookService,
  type WorkbookColumnSchema,
  type WorkbookDatasetDto,
} from "../../services/workbook.service";
import SheetChartRenderer, {
  type AggregationType,
  type ChartType,
  type SheetChartConfig,
  type TableCalculationType,
} from "../../components/viz/SheetChartRenderer";
import WorkbookBottomTabs from "../../components/viz/WorkbookBottomTabs";
import { applyApiError, extractApiError } from "../../lib/api/error";
import {
  buildCategorySeries,
  computeOverallMeasureValue,
  filterDatasetRows,
  formatFullNumber,
  isNumericColumn,
  normalizeFieldName,
  toFiniteNumber,
} from "../../utils/chart-aggregator";

interface SheetFilterItem {
  field: string;
  operator: "IN";
  values: string[];
}

function evaluateRowFormula(
  formula: string,
  row: Record<string, unknown>,
): number | string | null {
  const cleaned = formula
    .replace(/\b(SUM|AVG|MIN|MAX|ZN)\s*\(/gi, "(")
    .trim();
  // Safe arithmetic evaluation after substituting [FieldName] with numeric row values
  let expr = "";
  let lastIndex = 0;
  const regex = /\[([^\]]+)\]/g;
  let match: RegExpExecArray | null;
  const rowKeys = Object.keys(row);

  while ((match = regex.exec(cleaned)) !== null) {
    expr += cleaned.slice(lastIndex, match.index);
    const refName = match[1].trim().toLowerCase();
    const matchedKey = rowKeys.find((k) => k.toLowerCase() === refName);
    if (!matchedKey) return null;
    const numVal = toFiniteNumber(row[matchedKey]);
    if (numVal === null) return 0;
    expr += `(${numVal})`;
    lastIndex = regex.lastIndex;
  }
  expr += cleaned.slice(lastIndex);

  if (!/^[0-9+\-*/().\s]+$/.test(expr)) {
    return null;
  }
  try {
    // Parse simple arithmetic tokens safely without arbitrary code execution
    const result = Function(`"use strict"; return (${expr});`)() as unknown;
    return typeof result === "number" && Number.isFinite(result) ? result : null;
  } catch {
    return null;
  }
}

interface SchemaField extends Field {
  dataType: string;
}

const MARK_SLOTS: Array<{ slot: MarkSlot; label: string }> = [
  { slot: "color", label: "Color (Màu)" },
  { slot: "size", label: "Size (Cỡ)" },
  { slot: "label", label: "Label (Nhãn)" },
  { slot: "detail", label: "Detail (Chi tiết)" },
  { slot: "tooltip", label: "Tooltip" },
];

const AGGREGATION_OPTIONS: AggregationType[] = ["SUM", "AVG", "COUNT", "MIN", "MAX"];

const SHOW_ME_TYPES: Array<{ id: ChartType; label: string; icon: typeof BarChart3 }> = [
  { id: "BAR", label: "Cột", icon: BarChart3 },
  { id: "STACKED_BAR", label: "Cột chồng", icon: BarChart2 },
  { id: "LINE", label: "Đường", icon: LineChart },
  { id: "AREA", label: "Vùng", icon: TrendingUp },
  { id: "PIE", label: "Tròn", icon: PieChart },
  { id: "SCATTER", label: "Phân tán", icon: ScatterChart },
  { id: "TABLE", label: "Bảng", icon: TableIcon },
  { id: "KPI_CARD", label: "Thẻ KPI", icon: Hash },
];

export default function SheetBuilderPage() {
  const { id: routeSheetId } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const initialWbParam = searchParams.get("workbookId") || "";
  const nav = useNavigate();

  const {
    columns,
    rows,
    marks,
    chartType: userSelectedChartType,
    aggregation,
    tableCalculation,
    sortOrder,
    showMarkLabels,
    analytics,
    past,
    future,
    drop,
    remove,
    setShelves,
    swapAxes,
    dropMark,
    removeMark,
    setChartType,
    setAggregation,
    setTableCalculation,
    setSortOrder,
    setShowMarkLabels,
    setAnalytics,
    undo,
    redo,
    reset,
  } = useBuilderStore();

  const [workbooks, setWorkbooks] = useState<DashboardItem[]>([]);
  const [selectedWorkbookId, setSelectedWorkbookId] = useState<string>(initialWbParam);
  const [workbookSheets, setWorkbookSheets] = useState<Array<{ id: string; name: string }>>([]);
  const [workbookDashboards, setWorkbookDashboards] = useState<Array<{ id: string; name: string }>>([]);
  const [dataset, setDataset] = useState<WorkbookDatasetDto | null>(null);
  const [loadingDataset, setLoadingDataset] = useState(false);
  const [datasetError, setDatasetError] = useState<string | null>(null);

  const [leftTab, setLeftTab] = useState<"data" | "analytics">("data");
  const [calc, setCalc] = useState(false);
  const [over, setOver] = useState<"columns" | "rows" | null>(null);
  const [overMark, setOverMark] = useState<MarkSlot | null>(null);
  const [search, setSearch] = useState("");
  const [sheetName, setSheetName] = useState("Sheet 1");
  const [savedSheetId, setSavedSheetId] = useState<string | null>(
    routeSheetId && routeSheetId !== "new" ? routeSheetId : null,
  );
  const routeSheetIdRef = useRef(routeSheetId);
  useEffect(() => {
    routeSheetIdRef.current = routeSheetId;
  }, [routeSheetId]);
  const [saving, setSaving] = useState(false);
  const [savingTooltip, setSavingTooltip] = useState(false);
  const [calculatedFields, setCalculatedFields] = useState<CalculatedFieldDto[]>([]);
  const [parameters, setParameters] = useState<ParameterDto[]>([]);
  const [tooltipModalOpen, setTooltipModalOpen] = useState(false);
  const [tooltipConfig, setTooltipConfig] = useState<TooltipConfigDto>({
    showTooltip: true,
    template: "Giá trị: {value}",
    fields: [],
  });
  const [constantLineInput, setConstantLineInput] = useState("");
  const [sheetFilters, setSheetFilters] = useState<SheetFilterItem[]>([]);
  const [overFilter, setOverFilter] = useState(false);
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [filterFieldDraft, setFilterFieldDraft] = useState("");
  const [filterValuesDraft, setFilterValuesDraft] = useState<string[]>([]);
  const [filterSearch, setFilterSearch] = useState("");

  const toast = useUIStore((s) => s.toast);

  const loadCalculatedAndParameters = useCallback((wbId: string) => {
    const cfPromise = vizService.getCalculatedFields?.(DEFAULT_DATASOURCE_ID);
    if (cfPromise && typeof cfPromise.then === "function") {
      cfPromise
        .then((list) => {
          if (Array.isArray(list)) setCalculatedFields(list);
        })
        .catch(() => {
          // Ignore when offline
        });
    }
    const paramPromise = vizService.getParameters?.(wbId || DEFAULT_WORKBOOK_ID);
    if (paramPromise && typeof paramPromise.then === "function") {
      paramPromise
        .then((list) => {
          if (Array.isArray(list)) setParameters(list);
        })
        .catch(() => {
          // Ignore when offline
        });
    }
  }, []);

  // Load workbook list on mount
  useEffect(() => {
    let active = true;
    const listPromise = workbookService.list?.();
    if (listPromise && typeof listPromise.then === "function") {
      listPromise
        .then((list) => {
          if (!active || !Array.isArray(list)) return;
          setWorkbooks(list);
          if (!initialWbParam && list.length > 0) {
            setSelectedWorkbookId((prev) => prev || list[0].id);
          }
        })
        .catch(() => {
          if (active) setWorkbooks([]);
        });
    }
    return () => {
      active = false;
    };
  }, [initialWbParam]);

  // Load dataset from Contract A: GET /api/v1/workbooks/{id}/dataset
  useEffect(() => {
    if (!selectedWorkbookId) {
      return;
    }
    let active = true;
    loadCalculatedAndParameters(selectedWorkbookId);

    const dsPromise = workbookService.getDataset?.(selectedWorkbookId);
    const sheetsPromise = vizService.getSheets?.(selectedWorkbookId);
    if (sheetsPromise && typeof sheetsPromise.then === "function") {
      sheetsPromise
        .then((list) => {
          if (active && Array.isArray(list)) {
            setWorkbookSheets((prev) => {
              const map = new Map<string, { id: string; name: string }>();
              for (const s of list) map.set(s.id, { id: s.id, name: s.name });
              for (const p of prev) {
                if (!map.has(p.id)) map.set(p.id, p);
              }
              return Array.from(map.values());
            });
          }
        })
        .catch(() => {
          // Keep any locally saved sheets if initial list request fails
        });
    }
    const dashboardsPromise = vizService.getDashboards?.(selectedWorkbookId);
    if (dashboardsPromise && typeof dashboardsPromise.then === "function") {
      dashboardsPromise
        .then((list) => {
          if (active && Array.isArray(list)) {
            setWorkbookDashboards(list.map((d) => ({ id: d.id, name: d.name })));
          }
        })
        .catch(() => {
          if (active) setWorkbookDashboards([]);
        });
    }
    if (dsPromise && typeof dsPromise.then === "function") {
      Promise.resolve().then(() => {
        if (active) {
          setLoadingDataset(true);
          setDatasetError(null);
        }
      });
      dsPromise
        .then((ds) => {
          if (!active) return;
          setDataset(ds);
          const schemas = ds.columnSchemas ?? [];
          const firstDim = schemas.find(
            (c) =>
              c.role === "DIMENSION" ||
              c.dataType === "STRING" ||
              c.dataType === "DATE" ||
              c.dataType === "BOOLEAN",
          );
          const firstMeas = schemas.find(
            (c) => c.role === "MEASURE" || c.dataType === "NUMBER",
          );
          if (!routeSheetIdRef.current || routeSheetIdRef.current === "new") {
            const nextCols: Field[] = firstDim ? [{ name: firstDim.name, kind: "dimension" }] : [];
            const nextRows: Field[] = firstMeas ? [{ name: firstMeas.name, kind: "measure" }] : [];
            setShelves(nextCols, nextRows, false);
          }
        })
        .catch(() => {
          if (!active) return;
          setDataset(null);
          setDatasetError("Không thể tải dữ liệu từ Workbook này.");
        })
        .finally(() => {
          if (active) setLoadingDataset(false);
        });
    }

    return () => {
      active = false;
    };
  }, [selectedWorkbookId, loadCalculatedAndParameters, setShelves]);

  const resolveFieldKind = useCallback(
    (fieldName: string, fallback: "dimension" | "measure"): "dimension" | "measure" => {
      const clean = normalizeFieldName(fieldName).toLowerCase();
      const fromSchema = (dataset?.columnSchemas ?? []).find(
        (c) => c.name.toLowerCase() === clean,
      );
      if (fromSchema) {
        const isDim =
          fromSchema.role === "DIMENSION" ||
          fromSchema.dataType === "STRING" ||
          fromSchema.dataType === "DATE" ||
          fromSchema.dataType === "BOOLEAN";
        return isDim ? "dimension" : "measure";
      }
      if (dataset?.rows && dataset.rows.length > 0) {
        return isNumericColumn(dataset.rows, normalizeFieldName(fieldName))
          ? "measure"
          : "dimension";
      }
      return fallback;
    },
    [dataset],
  );

  // Load existing sheet config if editing /sheets/:id/edit
  useEffect(() => {
    if (!routeSheetId || routeSheetId === "new" || !vizService.getSheet) return;
    let active = true;
    const wbId = selectedWorkbookId || DEFAULT_WORKBOOK_ID;
    vizService
      .getSheet(wbId, routeSheetId)
      .then((sh) => {
        if (!active || !sh) return;
        setSavedSheetId(sh.id);
        setSheetName(sh.name);
        const cfg = (sh.config ?? sh.definition ?? {}) as Partial<SheetChartConfig>;
        if (Array.isArray(cfg.columns) || Array.isArray(cfg.rows)) {
          const cols: Field[] = (cfg.columns ?? []).map((n) => ({
            name: String(n),
            kind: resolveFieldKind(String(n), "dimension"),
          }));
          const rws: Field[] = (cfg.rows ?? []).map((n) => ({
            name: String(n),
            kind: resolveFieldKind(String(n), "measure"),
          }));
          setShelves(cols, rws, false);
        }
        if (cfg.chartType) {
          const normalized = String(cfg.chartType).trim().toUpperCase();
          setChartType((normalized === "KPI" ? "KPI_CARD" : normalized) as ChartType);
        }
        if (cfg.aggregation) setAggregation(cfg.aggregation);
        if (
          cfg.tableCalculation === "PERCENT_OF_TOTAL" ||
          cfg.tableCalculation === "RUNNING_TOTAL" ||
          cfg.tableCalculation === "NONE"
        ) {
          setTableCalculation(cfg.tableCalculation);
        } else {
          setTableCalculation("NONE");
        }
        if (cfg.sortOrder) setSortOrder(cfg.sortOrder);
        if (typeof cfg.showMarkLabels === "boolean") setShowMarkLabels(cfg.showMarkLabels);
        if (Array.isArray(cfg.filters)) {
          setSheetFilters(
            cfg.filters
              .filter((f) => f && typeof f.field === "string" && Array.isArray(f.values))
              .map((f) => ({
                field: f.field,
                operator: "IN" as const,
                values: f.values.map(String),
              })),
          );
        } else {
          setSheetFilters([]);
        }
        if (cfg.analytics) {
          setAnalytics({
            showAverageLine: Boolean(cfg.analytics.showAverageLine),
            constantLine: cfg.analytics.constantLine ?? null,
            showTotals: Boolean(cfg.analytics.showTotals),
          });
          setConstantLineInput(
            cfg.analytics.constantLine != null ? String(cfg.analytics.constantLine) : "",
          );
        }
        if (cfg.marks) {
          const markEntries: Array<[MarkSlot, string | null | undefined]> = [
            ["color", cfg.marks.color],
            ["size", cfg.marks.size],
            ["label", cfg.marks.label],
            ["detail", cfg.marks.detail],
            ["tooltip", cfg.marks.tooltip],
          ];
          for (const [slot, val] of markEntries) {
            if (val) {
              dropMark(slot, {
                name: String(val),
                kind: resolveFieldKind(String(val), slot === "size" ? "measure" : "dimension"),
              });
            } else {
              removeMark(slot);
            }
          }
        }
      })
      .catch(() => {
        // Ignore if sheet is not found yet
      });
    return () => {
      active = false;
    };
  }, [
    routeSheetId,
    selectedWorkbookId,
    resolveFieldKind,
    setShelves,
    setChartType,
    setAggregation,
    setTableCalculation,
    setSortOrder,
    setShowMarkLabels,
    setAnalytics,
    dropMark,
    removeMark,
  ]);

  const schemaFields = useMemo<SchemaField[]>(() => {
    const map = new Map<string, SchemaField>();
    const schemas: WorkbookColumnSchema[] = dataset?.columnSchemas ?? [];
    for (const col of schemas) {
      const isDim =
        col.role === "DIMENSION" ||
        col.dataType === "STRING" ||
        col.dataType === "DATE" ||
        col.dataType === "BOOLEAN";
      map.set(col.name.toLowerCase(), {
        name: col.name,
        kind: isDim ? "dimension" : "measure",
        dataType: col.dataType,
      });
    }
    for (const cf of calculatedFields) {
      const isDim =
        cf.role === "DIMENSION" ||
        cf.returnType === "STRING" ||
        cf.returnType === "DATE" ||
        cf.returnType === "BOOLEAN";
      map.set(cf.name.toLowerCase(), {
        name: cf.name,
        kind: isDim ? "dimension" : "measure",
        dataType: cf.returnType,
      });
    }
    return Array.from(map.values());
  }, [dataset, calculatedFields]);

  const filteredFields = useMemo(() => {
    if (!search.trim()) return schemaFields;
    const q = search.trim().toLowerCase();
    return schemaFields.filter((f) => f.name.toLowerCase().includes(q));
  }, [search, schemaFields]);

  const dimensions = useMemo(
    () => filteredFields.filter((f) => f.kind === "dimension"),
    [filteredFields],
  );
  const measures = useMemo(
    () => filteredFields.filter((f) => f.kind === "measure"),
    [filteredFields],
  );

  const activeRows = useMemo(() => {
    const base = dataset?.rows ?? [];
    if (base.length === 0 || calculatedFields.length === 0) return base;
    return base.map((row) => {
      let enriched: Record<string, unknown> | null = null;
      for (const cf of calculatedFields) {
        if (!cf.name || cf.name in row) continue;
        const computed = evaluateRowFormula(cf.formula, enriched ?? row);
        if (computed !== null) {
          if (!enriched) enriched = { ...row };
          enriched[cf.name] = computed;
        }
      }
      return enriched ?? row;
    });
  }, [dataset, calculatedFields]);

  const suggestedChartType = useMemo<ChartType>(() => {
    const dimCount =
      columns.filter((f) => f.kind === "dimension").length +
      rows.filter((f) => f.kind === "dimension").length;
    const measCount =
      columns.filter((f) => f.kind === "measure").length +
      rows.filter((f) => f.kind === "measure").length;

    const firstColName = normalizeFieldName(columns[0]?.name ?? "").toLowerCase();
    const firstSchema = schemaFields.find((s) => s.name.toLowerCase() === firstColName);
    const isDateAxis =
      firstSchema?.dataType === "DATE" ||
      firstColName.includes("date") ||
      firstColName.includes("ngày") ||
      firstColName.includes("tháng");

    if (measCount >= 2 && dimCount === 0) return "SCATTER";
    if (isDateAxis && measCount >= 1) return "LINE";
    if (marks.color && dimCount >= 1 && measCount >= 1) return "STACKED_BAR";
    return "BAR";
  }, [columns, rows, marks.color, schemaFields]);

  const selectedChartType: ChartType = userSelectedChartType ?? suggestedChartType;

  const chartConfig = useMemo<SheetChartConfig>(
    () => ({
      chartType: selectedChartType,
      columns: columns.map((c) => normalizeFieldName(c.name)),
      rows: rows.map((r) => normalizeFieldName(r.name)),
      aggregation,
      tableCalculation,
      sortOrder,
      showMarkLabels,
      marks: {
        color: marks.color?.name ?? null,
        size: marks.size?.name ?? null,
        label: marks.label?.name ?? null,
        detail: marks.detail?.name ?? null,
        tooltip: marks.tooltip?.name ?? null,
      },
      filters: sheetFilters,
      analytics: {
        showAverageLine: analytics.showAverageLine,
        constantLine: analytics.constantLine,
        showTotals: analytics.showTotals,
      },
    }),
    [
      selectedChartType,
      columns,
      rows,
      aggregation,
      tableCalculation,
      sortOrder,
      showMarkLabels,
      marks,
      sheetFilters,
      analytics,
    ],
  );

  const filteredActiveRows = useMemo(
    () => filterDatasetRows(activeRows, { filters: sheetFilters }),
    [activeRows, sheetFilters],
  );

  const summaryStats = useMemo(
    () => buildCategorySeries(filteredActiveRows, chartConfig),
    [filteredActiveRows, chartConfig],
  );

  const effectiveMarkCount = useMemo(() => {
    return summaryStats.data.length > 0 ? summaryStats.data.length : filteredActiveRows.length;
  }, [summaryStats.data.length, filteredActiveRows.length]);

  const markWarning = effectiveMarkCount > 100_000;

  const primaryMeasureName = useMemo(() => {
    const measInRows = rows.find((r) => r.kind === "measure");
    if (measInRows) return normalizeFieldName(measInRows.name);
    const measInCols = columns.find((c) => c.kind === "measure");
    if (measInCols) return normalizeFieldName(measInCols.name);
    return rows[0] ? normalizeFieldName(rows[0].name) : "";
  }, [columns, rows]);

  const statusMeasureValue = useMemo(
    () => computeOverallMeasureValue(filteredActiveRows, primaryMeasureName, aggregation),
    [filteredActiveRows, primaryMeasureName, aggregation],
  );

  const openFilterEditor = useCallback(
    (targetFieldName?: string) => {
      const fallbackField =
        targetFieldName ||
        dimensions[0]?.name ||
        schemaFields[0]?.name ||
        "";
      if (!fallbackField) {
        toast("Chưa có trường dữ liệu nào để lọc", "error");
        return;
      }
      const cleanName = normalizeFieldName(fallbackField);
      setFilterFieldDraft(cleanName);
      setFilterSearch("");
      const existing = sheetFilters.find((f) => f.field === cleanName);
      if (existing) {
        setFilterValuesDraft(existing.values);
      } else {
        const distinct = Array.from(
          new Set(activeRows.map((r) => String(r[cleanName] ?? ""))),
        ).slice(0, 200);
        setFilterValuesDraft(distinct);
      }
      setFilterModalOpen(true);
    },
    [dimensions, schemaFields, sheetFilters, activeRows, toast],
  );

  const distinctFilterOptions = useMemo(() => {
    if (!filterFieldDraft) return [];
    const vals = Array.from(
      new Set(activeRows.map((r) => String(r[filterFieldDraft] ?? ""))),
    ).sort((a, b) => a.localeCompare(b, "vi"));
    if (!filterSearch.trim()) return vals.slice(0, 200);
    const q = filterSearch.trim().toLowerCase();
    return vals.filter((v) => v.toLowerCase().includes(q)).slice(0, 200);
  }, [activeRows, filterFieldDraft, filterSearch]);

  const handleApplyFilter = () => {
    if (!filterFieldDraft) return;
    setSheetFilters((prev) => {
      const others = prev.filter((f) => f.field !== filterFieldDraft);
      if (filterValuesDraft.length === 0) {
        return others;
      }
      return [
        ...others,
        { field: filterFieldDraft, operator: "IN", values: filterValuesDraft },
      ];
    });
    setFilterModalOpen(false);
    toast(`Đã áp dụng bộ lọc trên trường "${filterFieldDraft}"`);
  };

  const drag = (e: React.DragEvent, f: Field) => {
    e.dataTransfer.setData("field", JSON.stringify({ name: f.name, kind: f.kind }));
  };

  const receive = (e: React.DragEvent, s: "columns" | "rows") => {
    e.preventDefault();
    try {
      const fieldData = JSON.parse(e.dataTransfer.getData("field")) as Field;
      drop(s, fieldData);
    } catch {
      // Ignored
    }
    setOver(null);
  };

  const receiveMark = (e: React.DragEvent, slot: MarkSlot) => {
    e.preventDefault();
    try {
      const fieldData = JSON.parse(e.dataTransfer.getData("field")) as Field;
      dropMark(slot, fieldData);
      toast(`Đã gắn "${fieldData.name}" vào thẻ ${slot.toUpperCase()}`);
    } catch {
      // Ignored
    }
    setOverMark(null);
  };

  const cycleSortOrder = () => {
    const next = sortOrder === "NONE" ? "DESC" : sortOrder === "DESC" ? "ASC" : "NONE";
    setSortOrder(next);
  };

  const handleSaveSheet = async () => {
    if (!sheetName.trim()) {
      toast("Tên sheet không được để trống", "error");
      return;
    }
    const targetWbId = selectedWorkbookId || DEFAULT_WORKBOOK_ID;
    setSaving(true);
    try {
      const payload = {
        datasourceId: DEFAULT_DATASOURCE_ID,
        name: sheetName.trim(),
        chartType: selectedChartType,
        config: chartConfig as unknown as Record<string, unknown>,
        definition: chartConfig as unknown as Record<string, unknown>,
        tooltipConfig,
      };
      const saved = savedSheetId
        ? await vizService.updateSheet(targetWbId, savedSheetId, payload)
        : await vizService.saveSheet(targetWbId, payload);
      const trimmedName = sheetName.trim();
      if (saved?.id) {
        const displayName = saved.name || trimmedName;
        setSavedSheetId(saved.id);
        setWorkbookSheets((prev) => {
          const exists = prev.some((s) => s.id === saved.id);
          return exists
            ? prev.map((s) => (s.id === saved.id ? { id: saved.id, name: displayName } : s))
            : [...prev, { id: saved.id, name: displayName }];
        });
        if (!routeSheetId || routeSheetId === "new" || routeSheetId !== saved.id) {
          nav(`/sheets/${saved.id}/edit?workbookId=${encodeURIComponent(targetWbId)}`, {
            replace: true,
          });
        }
      }
      toast(`Đã lưu sheet "${trimmedName}" thành công!`);
    } catch (err) {
      const apiErr = extractApiError(err);
      const errMsg = apiErr?.code
        ? `${apiErr.code}: ${apiErr.message}`
        : applyApiError(err, { fallbackMessage: `Không thể lưu sheet "${sheetName.trim()}"` });
      toast(errMsg, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleApplyTooltip = async () => {
    const targetWbId = selectedWorkbookId || DEFAULT_WORKBOOK_ID;
    setSavingTooltip(true);
    try {
      const targetSheetId = savedSheetId || "sh-draft";
      if (vizService.updateTooltip) {
        await vizService.updateTooltip(targetWbId, targetSheetId, tooltipConfig);
      }
      toast("Đã lưu cấu hình Tooltip");
      setTooltipModalOpen(false);
    } catch {
      toast("Đã áp dụng cấu hình Tooltip trên phiên hiện tại");
      setTooltipModalOpen(false);
    } finally {
      setSavingTooltip(false);
    }
  };

  const renderFieldTypeIcon = (field: SchemaField) => {
    if (field.kind === "measure" || field.dataType === "NUMBER") {
      return <Hash className="size-3.5 shrink-0 text-emerald-600" />;
    }
    if (field.dataType === "DATE") {
      return <Calendar className="size-3.5 shrink-0 text-sky-600" />;
    }
    return <Type className="size-3.5 shrink-0 text-sky-600" />;
  };

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col">
      {/* Top Action Bar */}
      <div className="border-b bg-white px-6 py-3">
        <PageHeader
          title={`Sheet · ${sheetName || "Chưa đặt tên"}`}
          eyebrow={
            dataset
              ? `${dataset.name} (${dataset.fileName}) › Visual Analytics Studio`
              : "Visual Analytics Studio"
          }
          actions={
            <>
              <Button onClick={undo} disabled={!past.length} title="Hoàn tác">
                <Undo2 className="size-4" />
                Hoàn tác
              </Button>
              <Button onClick={redo} disabled={!future.length} title="Làm lại">
                <Redo2 className="size-4" />
                Làm lại
              </Button>
              <Button
                onClick={swapAxes}
                disabled={columns.length === 0 && rows.length === 0}
                title="Đảo trục Cột ↔ Hàng"
              >
                <ArrowLeftRight className="size-4" />
                Đảo trục
              </Button>
              <Button onClick={cycleSortOrder} title="Sắp xếp Tăng / Giảm / Mặc định">
                <ArrowUpDown className="size-4" />
                {sortOrder === "DESC"
                  ? "Giảm dần"
                  : sortOrder === "ASC"
                    ? "Tăng dần"
                    : "Sắp xếp"}
              </Button>
              <Button
                variant={showMarkLabels ? "primary" : "secondary"}
                onClick={() => setShowMarkLabels(!showMarkLabels)}
                title="Hiện nhãn số trên biểu đồ"
              >
                <Tag className="size-4" />
                Hiện nhãn số
              </Button>
              <Button onClick={() => setTooltipModalOpen(true)}>
                <Sliders className="size-4" />
                Tùy biến Tooltip
              </Button>
              <Button variant="primary" loading={saving} onClick={handleSaveSheet}>
                <Save className="size-4" />
                Lưu Sheet
              </Button>
              <Button
                onClick={() => {
                  const wbId = selectedWorkbookId || DEFAULT_WORKBOOK_ID;
                  nav(`/dashboards/new/design?workbookId=${encodeURIComponent(wbId)}`);
                }}
              >
                <LayoutDashboard className="size-4" />
                Tạo dashboard
              </Button>
            </>
          }
        />
      </div>

      {/* Main 3-Column Studio Workspace */}
      <div className="grid flex-1 grid-cols-[220px_minmax(0,1fr)_250px] xl:grid-cols-[260px_minmax(0,1fr)_270px] border-b max-md:hidden">
        {/* Left Sidebar: Data / Analytics Tabs */}
        <aside className="flex flex-col border-r bg-white overflow-y-auto">
          <div className="grid grid-cols-2 border-b text-xs font-semibold">
            <button
              type="button"
              onClick={() => setLeftTab("data")}
              className={`py-2.5 text-center transition-colors ${
                leftTab === "data"
                  ? "border-b-2 border-primary text-primary bg-primary-tint/20"
                  : "text-muted-foreground hover:text-ink"
              }`}
            >
              Data
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("analytics")}
              className={`py-2.5 text-center transition-colors ${
                leftTab === "analytics"
                  ? "border-b-2 border-primary text-primary bg-primary-tint/20"
                  : "text-muted-foreground hover:text-ink"
              }`}
            >
              Analytics
            </button>
          </div>

          <div className="p-4 flex-1 overflow-y-auto">
            {leftTab === "data" ? (
              <>
                {/* Workbook / Data Source Selector */}
                <div className="mb-3">
                  <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Nguồn dữ liệu (Workbook)
                  </span>
                  <Select
                    aria-label="Chọn Workbook"
                    className="mt-1 w-full text-xs"
                    value={selectedWorkbookId}
                    onChange={(e) => {
                      const nextWbId = e.target.value;
                      setSelectedWorkbookId(nextWbId);
                      setSavedSheetId(null);
                      setWorkbookSheets([]);
                      setWorkbookDashboards([]);
                      setSheetName("Sheet 1");
                      setConstantLineInput("");
                      reset();
                    }}
                  >
                    {workbooks.length === 0 ? (
                      <option value="">-- Chưa có Workbook --</option>
                    ) : (
                      workbooks.map((wb) => (
                        <option key={wb.id} value={wb.id}>
                          {wb.name}
                        </option>
                      ))
                    )}
                  </Select>
                  {loadingDataset && (
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      Đang tải schema & dữ liệu thật...
                    </div>
                  )}
                  {datasetError && (
                    <div className="mt-1 text-[11px] text-red-600">{datasetError}</div>
                  )}
                </div>

                {/* Quick Field Search */}
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                  <Input
                    className="pl-9 text-xs"
                    placeholder="Tìm kiếm trường dữ liệu"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>

                {/* Dimensions (Blue) */}
                <div className="mt-4 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-sky-700">
                    Dimensions ({dimensions.length})
                  </span>
                </div>
                <div className="mt-2 space-y-1.5">
                  {dimensions.map((f) => (
                    <div
                      key={f.name}
                      draggable
                      onDragStart={(e) => drag(e, f)}
                      className="flex cursor-grab items-center gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-1.5 text-xs font-medium text-sky-900 hover:border-sky-400 active:cursor-grabbing"
                    >
                      {renderFieldTypeIcon(f)}
                      <span className="truncate">{f.name}</span>
                    </div>
                  ))}
                </div>

                {/* Measures (Green) */}
                <div className="mt-5 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                    Measures ({measures.length})
                  </span>
                </div>
                <div className="mt-2 space-y-1.5">
                  {measures.map((f) => (
                    <div
                      key={f.name}
                      draggable
                      onDragStart={(e) => drag(e, f)}
                      className="flex cursor-grab items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-medium text-emerald-900 hover:border-emerald-400 active:cursor-grabbing"
                    >
                      {renderFieldTypeIcon(f)}
                      <span className="truncate">{f.name}</span>
                    </div>
                  ))}
                </div>

                <Button className="mt-4 w-full text-xs" onClick={() => setCalc(true)}>
                  <Calculator className="size-4" />
                  Tạo trường tính toán
                </Button>

                {parameters.length > 0 && (
                  <div className="mt-5 border-t pt-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Parameters
                    </div>
                    <div className="mt-2 space-y-1.5">
                      {parameters.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between rounded-lg border bg-muted/40 px-2.5 py-1.5 text-xs"
                        >
                          <span className="truncate font-medium text-ink">{p.name}</span>
                          <span className="ml-2 shrink-0 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-primary border">
                            {p.currentValue}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              /* Analytics Tab */
              <div className="space-y-4 text-xs">
                <div className="font-semibold uppercase tracking-wide text-muted-foreground">
                  Đường tham chiếu & Tổng hợp
                </div>

                <label className="flex items-center justify-between rounded-lg border p-3 cursor-pointer hover:bg-muted/30">
                  <div>
                    <div className="font-medium text-ink">Đường trung bình (Average Line)</div>
                    <div className="text-[11px] text-muted-foreground">
                      Hiển thị nét đứt trung bình trên Cột/Đường/Vùng
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={analytics.showAverageLine}
                    onChange={(e) => setAnalytics({ showAverageLine: e.target.checked })}
                    className="accent-primary"
                  />
                </label>

                <div className="rounded-lg border p-3 space-y-2">
                  <div className="font-medium text-ink">Đường hằng số (Constant Line)</div>
                  <div className="flex gap-2">
                    <Input
                      type="number"
                      placeholder="Nhập ngưỡng..."
                      className="h-8 text-xs"
                      value={constantLineInput}
                      onChange={(e) => {
                        setConstantLineInput(e.target.value);
                        const num = e.target.value.trim() ? Number(e.target.value) : null;
                        setAnalytics({
                          constantLine: num !== null && Number.isFinite(num) ? num : null,
                        });
                      }}
                    />
                    {analytics.constantLine !== null && (
                      <Button
                        className="h-8 px-2 text-xs"
                        onClick={() => {
                          setConstantLineInput("");
                          setAnalytics({ constantLine: null });
                        }}
                      >
                        Xóa
                      </Button>
                    )}
                  </div>
                </div>

                <label className="flex items-center justify-between rounded-lg border p-3 cursor-pointer hover:bg-muted/30">
                  <div>
                    <div className="font-medium text-ink">Tổng cộng (Totals)</div>
                    <div className="text-[11px] text-muted-foreground">
                      Hiển thị hàng tổng ở đáy Bảng dữ liệu
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={analytics.showTotals}
                    onChange={(e) => setAnalytics({ showTotals: e.target.checked })}
                    className="accent-primary"
                  />
                </label>

                <div className="rounded-lg border p-3 space-y-2">
                  <div className="font-medium text-ink">Phép tính bảng nhanh (Table Calc)</div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {(
                      [
                        { id: "NONE", label: "Giá trị gốc" },
                        { id: "PERCENT_OF_TOTAL", label: "Tỉ trọng (% of Total)" },
                        { id: "RUNNING_TOTAL", label: "Lũy kế (Running Total)" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTableCalculation(opt.id)}
                        className={`rounded-md border px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                          tableCalculation === opt.id
                            ? "border-primary bg-primary-tint text-primary font-semibold"
                            : "border-border bg-white text-ink hover:border-primary/60"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Interactive Marks Card */}
            <div className="mt-5 border-t pt-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Thẻ Marks
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {MARK_SLOTS.map(({ slot, label }) => {
                  const assigned = marks[slot];
                  const isHover = overMark === slot;
                  return (
                    <div
                      key={slot}
                      data-testid={`mark-slot-${slot}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setOverMark(slot);
                      }}
                      onDragLeave={() => setOverMark((prev) => (prev === slot ? null : prev))}
                      onDrop={(e) => receiveMark(e, slot)}
                      onClick={() => {
                        if (slot === "tooltip") setTooltipModalOpen(true);
                      }}
                      className={`rounded-lg border p-2 text-center text-[10px] cursor-pointer transition-colors ${
                        isHover
                          ? "border-dashed border-primary bg-primary-tint/40 text-primary"
                          : assigned
                            ? "border-primary/40 bg-primary-tint/20 text-ink"
                            : "border-dashed border-muted-foreground/30 text-muted-foreground hover:border-primary"
                      }`}
                    >
                      <div className="font-semibold">{label}</div>
                      {assigned ? (
                        <div className="mt-1 inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-primary border">
                          <span className="truncate max-w-[68px]">{assigned.name}</span>
                          <button
                            type="button"
                            aria-label={`Gỡ ${assigned.name} khỏi ${label}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              removeMark(slot);
                            }}
                            className="hover:text-red-600"
                          >
                            <X className="size-2.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="mt-0.5 text-[9px] text-muted-foreground/70">Kéo trường vào</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </aside>

        {/* Center: Shelves + Live Chart Canvas */}
        <main className="dot-grid flex min-w-0 flex-col bg-muted/40 p-5 overflow-auto">
          <Shelf
            label="Cột"
            fields={columns}
            isOver={over === "columns"}
            aggregation={aggregation}
            onAggregationChange={setAggregation}
            onOver={(v) => setOver(v ? "columns" : null)}
            onDrop={(e) => receive(e, "columns")}
            onRemove={(i) => remove("columns", i)}
          />
          <Shelf
            label="Hàng"
            fields={rows}
            isOver={over === "rows"}
            aggregation={aggregation}
            onAggregationChange={setAggregation}
            onOver={(v) => setOver(v ? "rows" : null)}
            onDrop={(e) => receive(e, "rows")}
            onRemove={(i) => remove("rows", i)}
          />

          {/* Filters Shelf (UC15 / F6) */}
          <div
            data-testid="sheet-filters-shelf"
            onDragOver={(e) => {
              e.preventDefault();
              setOverFilter(true);
            }}
            onDragLeave={() => setOverFilter(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOverFilter(false);
              try {
                const fieldData = JSON.parse(e.dataTransfer.getData("field")) as Field;
                if (fieldData?.name) openFilterEditor(fieldData.name);
              } catch {
                // Ignored
              }
            }}
            className={`mb-2 flex min-h-11 flex-wrap items-center gap-2 rounded-lg border bg-white p-2 shadow-sm transition-colors ${
              overFilter ? "border-dashed border-primary bg-primary-tint/20" : ""
            }`}
          >
            <span className="inline-flex w-16 items-center gap-1 text-xs font-semibold text-muted-foreground">
              <Filter className="size-3.5" />
              Bộ lọc
            </span>
            {sheetFilters.map((flt) => (
              <span
                key={flt.field}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900"
              >
                <button
                  type="button"
                  onClick={() => openFilterEditor(flt.field)}
                  className="hover:underline"
                  title={`Sửa bộ lọc ${flt.field}`}
                >
                  {flt.field} ({flt.values.length})
                </button>
                <button
                  type="button"
                  aria-label={`Gỡ bộ lọc ${flt.field}`}
                  onClick={() =>
                    setSheetFilters((prev) => prev.filter((item) => item.field !== flt.field))
                  }
                  className="hover:text-red-600"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => openFilterEditor()}
              className="inline-flex items-center gap-1 rounded-full border border-dashed px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary"
            >
              <Plus className="size-3" />
              Thêm bộ lọc
            </button>
          </div>

          {/* ERR-VIZ-04 Performance Warning Banner (> 100,000 marks) */}
          {markWarning && (
            <div
              data-testid="err-viz-04-warning"
              className="mt-2 flex items-start gap-2 rounded-lg border border-primary-border bg-primary-tint p-3 text-xs text-primary"
            >
              <Info className="mt-0.5 size-4 shrink-0" />
              <span>
                <b>ERR-VIZ-04:</b> Biểu đồ có hơn 100.000 điểm dữ liệu (
                {effectiveMarkCount.toLocaleString("vi-VN")} marks) và có thể chậm. Hãy thêm bộ lọc
                hoặc tổng hợp dữ liệu.
              </span>
            </div>
          )}

          {/* Live Visualization Area */}
          <div className="mt-3 flex-1 rounded-xl border bg-white p-5 shadow-sm flex flex-col">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <div>
                <h2 className="text-sm font-bold text-ink">{sheetName || "Sheet 1"}</h2>
                <p className="text-xs text-muted-foreground">
                  Hiển thị: {selectedChartType}
                  {dataset ? ` · Nguồn: ${dataset.fileName}` : ""}
                  {rows.length > 0 ? ` · Hàm: ${aggregation}` : ""}
                  {tableCalculation === "PERCENT_OF_TOTAL"
                    ? " · Tỉ trọng (% of Total)"
                    : tableCalculation === "RUNNING_TOTAL"
                      ? " · Lũy kế (Running Total)"
                      : ""}
                </p>
              </div>
              {selectedChartType === "PIE" && (
                <span className="text-[11px] text-muted-foreground">
                  Biểu đồ tròn hiển thị tối đa 6 phần (Top 5 + Khác)
                </span>
              )}
            </div>

            <div className="flex-1 min-h-[380px]">
              <SheetChartRenderer rows={activeRows} config={chartConfig} height={390} />
            </div>
          </div>
        </main>

        {/* Right Sidebar: Show Me + Sheet Properties */}
        <aside className="border-l bg-white p-4 overflow-y-auto">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Show Me
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {SHOW_ME_TYPES.map((t) => {
              const Icon = t.icon;
              const isSelected = selectedChartType === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setChartType(t.id)}
                  className={`flex flex-col items-center justify-center rounded-lg border p-2 text-center text-[11px] transition-colors ${
                    isSelected
                      ? "border-primary bg-primary-tint text-primary font-semibold"
                      : "hover:border-ink text-muted-foreground"
                  }`}
                >
                  <Icon className="mb-1 size-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="mt-5 border-t pt-4 space-y-3">
            <div className="font-semibold text-sm">Thuộc tính Sheet</div>
            <div>
              <Label required>Tên sheet</Label>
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
                onChange={(e) => setChartType(e.target.value as ChartType)}
              >
                <option value="BAR">Biểu đồ cột (Bar Chart)</option>
                <option value="STACKED_BAR">Biểu đồ cột chồng (Stacked Bar)</option>
                <option value="LINE">Biểu đồ đường (Line Chart)</option>
                <option value="AREA">Biểu đồ vùng (Area Chart)</option>
                <option value="PIE">Biểu đồ tròn (Pie Chart)</option>
                <option value="SCATTER">Biểu đồ phân tán (Scatter Plot)</option>
                <option value="TABLE">Bảng dữ liệu (Table)</option>
                <option value="KPI_CARD">Thẻ chỉ số KPI (KPI Card)</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="table-calculation-select">Phép tính bảng (Table Calc)</Label>
              <Select
                id="table-calculation-select"
                data-testid="table-calculation-select"
                aria-label="Phép tính bảng (Table Calc)"
                className="w-full text-xs"
                value={tableCalculation}
                onChange={(e) => setTableCalculation(e.target.value as TableCalculationType)}
              >
                <option value="NONE">Giá trị gốc</option>
                <option value="PERCENT_OF_TOTAL">Tỉ trọng (% of Total)</option>
                <option value="RUNNING_TOTAL">Lũy kế (Running Total)</option>
              </Select>
            </div>

            <div className="pt-2">
              <Button
                variant="primary"
                className="w-full"
                loading={saving}
                onClick={handleSaveSheet}
              >
                <Save className="size-4" />
                Lưu cấu hình sheet
              </Button>
            </div>
          </div>
        </aside>
      </div>

      {/* Tableau-style Bottom Status Bar */}
      <footer className="flex items-center justify-between border-t bg-white px-6 py-2 text-xs text-muted-foreground max-md:hidden">
        <div className="flex items-center gap-4">
          <span>
            <strong className="text-ink">{effectiveMarkCount.toLocaleString("vi-VN")}</strong> marks
          </span>
          <span>
            <strong className="text-ink">{filteredActiveRows.length.toLocaleString("vi-VN")}</strong>{" "}
            dòng
          </span>
          {primaryMeasureName && (
            <span>
              {aggregation}({primaryMeasureName}):{" "}
              <strong className="text-ink">{formatFullNumber(statusMeasureValue)}</strong>
            </span>
          )}
        </div>
        <div>{dataset ? `Dataset: ${dataset.fileName}` : "Chưa chọn Workbook"}</div>
      </footer>

      <div className="m-6 rounded-xl border border-primary-border bg-primary-tint p-6 text-center md:hidden">
        Vui lòng dùng máy tính để sử dụng Sheet Builder
      </div>

      {/* Calculated Field & Parameter Dialog (UC16) */}
      <CalculatedFieldDialog
        open={calc}
        onOpenChange={setCalc}
        datasourceId={DEFAULT_DATASOURCE_ID}
        workbookId={selectedWorkbookId || DEFAULT_WORKBOOK_ID}
        availableFields={schemaFields.map((f) => f.name)}
        onFieldCreated={(field) => {
          setCalculatedFields((prev) => {
            const filtered = prev.filter(
              (f) => f.id !== field.id && f.name.toLowerCase() !== field.name.toLowerCase(),
            );
            return [...filtered, field];
          });
        }}
        onParameterCreated={(param) => {
          setParameters((prev) => {
            const filtered = prev.filter(
              (p) => p.id !== param.id && p.name.toLowerCase() !== param.name.toLowerCase(),
            );
            return [...filtered, param];
          });
        }}
        onSuccess={() => loadCalculatedAndParameters(selectedWorkbookId || DEFAULT_WORKBOOK_ID)}
      />

      {/* Tooltip Customization Modal (UC18 / BUS-VIZ-10) */}
      <Dialog
        open={tooltipModalOpen}
        onOpenChange={setTooltipModalOpen}
        title="Tùy biến Tooltip"
      >
        <div className="space-y-4">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={tooltipConfig.showTooltip ?? true}
              onChange={(e) =>
                setTooltipConfig({ ...tooltipConfig, showTooltip: e.target.checked })
              }
              className="accent-primary"
            />
            Bật hiển thị Tooltip khi di chuột
          </label>
          <div>
            <Label>Mẫu định dạng Tooltip (Template)</Label>
            <Input
              value={tooltipConfig.template ?? ""}
              onChange={(e) => setTooltipConfig({ ...tooltipConfig, template: e.target.value })}
              placeholder="Ví dụ: {month}: Doanh số là {value}"
            />
          </div>
          <div className="flex justify-end gap-2 border-t pt-3">
            <Button onClick={() => setTooltipModalOpen(false)}>Đóng</Button>
            <Button variant="primary" loading={savingTooltip} onClick={handleApplyTooltip}>
              Áp dụng
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Sheet Field Filter Dialog (UC15 / F6) */}
      <Dialog
        open={filterModalOpen}
        onOpenChange={setFilterModalOpen}
        title="Cấu hình Bộ lọc Trường"
      >
        <div className="space-y-4">
          <div>
            <Label required>Chọn trường cần lọc</Label>
            <Select
              aria-label="Trường cần lọc"
              className="w-full text-xs"
              value={filterFieldDraft}
              onChange={(e) => {
                const nextField = e.target.value;
                setFilterFieldDraft(nextField);
                setFilterSearch("");
                const existing = sheetFilters.find((f) => f.field === nextField);
                if (existing) {
                  setFilterValuesDraft(existing.values);
                } else {
                  const distinct = Array.from(
                    new Set(activeRows.map((r) => String(r[nextField] ?? ""))),
                  ).slice(0, 200);
                  setFilterValuesDraft(distinct);
                }
              }}
            >
              {schemaFields.map((f) => (
                <option key={f.name} value={f.name}>
                  {f.name} ({f.kind === "measure" ? "Đo lường" : "Chiều"})
                </option>
              ))}
            </Select>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <Label>Giá trị giữ lại ({filterValuesDraft.length} đã chọn)</Label>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setFilterValuesDraft([...distinctFilterOptions])}
                  className="font-medium text-primary hover:underline"
                >
                  Chọn tất cả
                </button>
                <span className="text-border">|</span>
                <button
                  type="button"
                  onClick={() => setFilterValuesDraft([])}
                  className="text-muted-foreground hover:text-ink hover:underline"
                >
                  Bỏ chọn
                </button>
              </div>
            </div>
            <Input
              value={filterSearch}
              onChange={(e) => setFilterSearch(e.target.value)}
              placeholder="Tìm giá trị..."
              className="mb-2 h-8 text-xs"
            />
            <div className="max-h-52 space-y-1 overflow-y-auto rounded-lg border bg-muted/20 p-2.5 text-xs">
              {distinctFilterOptions.length === 0 ? (
                <div className="py-4 text-center text-muted-foreground">
                  Không có giá trị phù hợp.
                </div>
              ) : (
                distinctFilterOptions.map((val) => {
                  const checked = filterValuesDraft.includes(val);
                  return (
                    <label
                      key={val || "__empty__"}
                      className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-white"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setFilterValuesDraft((prev) =>
                            e.target.checked
                              ? [...prev, val]
                              : prev.filter((item) => item !== val),
                          );
                        }}
                        className="accent-primary"
                      />
                      <span className="truncate">{val || "(Trống)"}</span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t pt-3">
            <Button onClick={() => setFilterModalOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={handleApplyFilter}>
              Áp dụng bộ lọc
            </Button>
          </div>
        </div>
      </Dialog>
      {/* Tableau-style Workbook Bottom Tabs */}
      <WorkbookBottomTabs
        workbookId={selectedWorkbookId || DEFAULT_WORKBOOK_ID}
        activeTab={{ kind: "SHEET", id: savedSheetId ?? "new" }}
        sheets={workbookSheets}
        dashboards={workbookDashboards}
        onSelectTab={(tab) => {
          const targetWb = selectedWorkbookId || DEFAULT_WORKBOOK_ID;
          if (tab.kind === "DATASOURCE") {
            nav(`/datasources/${targetWb}/model`);
            return;
          }
          if (tab.kind === "SHEET" && tab.id) {
            nav(`/sheets/${tab.id}/edit?workbookId=${targetWb}`);
            return;
          }
          if (tab.kind === "DASHBOARD" && tab.id) {
            nav(`/dashboards/${tab.id}/design`);
          }
        }}
        onCreateSheet={() => {
          const targetWb = selectedWorkbookId || DEFAULT_WORKBOOK_ID;
          reset();
          setSheetFilters([]);
          setSavedSheetId(null);
          setSheetName(`Sheet ${workbookSheets.length + 1}`);
          nav(`/sheets/new/edit?workbookId=${targetWb}`);
        }}
        onCreateDashboard={() => {
          const targetWb = selectedWorkbookId || DEFAULT_WORKBOOK_ID;
          nav(`/dashboards/new/design?workbookId=${encodeURIComponent(targetWb)}`);
        }}
      />
    </div>
  );
}

function Shelf({
  label,
  fields,
  isOver,
  aggregation,
  onAggregationChange,
  onOver,
  onDrop,
  onRemove,
}: {
  label: string;
  fields: Field[];
  isOver: boolean;
  aggregation?: AggregationType;
  onAggregationChange?: (agg: AggregationType) => void;
  onOver: (v: boolean) => void;
  onDrop: (e: React.DragEvent) => void;
  onRemove: (i: number) => void;
}) {
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        onOver(true);
      }}
      onDragLeave={() => onOver(false)}
      onDrop={onDrop}
      className={`mb-2 flex min-h-12 flex-wrap items-center gap-2 rounded-lg border bg-white p-2 shadow-sm transition-colors ${
        isOver ? "border-dashed border-primary bg-primary-tint/20" : ""
      }`}
    >
      <span className="w-12 text-xs font-semibold text-muted-foreground">{label}</span>
      {fields.length === 0 && (
        <span className="text-xs text-muted-foreground/70">Kéo trường vào đây...</span>
      )}
      {fields.map((f, i) => (
        <span
          key={`${f.name}-${i}`}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
            f.kind === "measure"
              ? "bg-emerald-100 text-emerald-900"
              : "bg-sky-100 text-sky-900"
          }`}
        >
          {f.kind === "measure" && aggregation && onAggregationChange ? (
            <select
              aria-label={`Hàm tổng hợp cho ${f.name}`}
              value={aggregation}
              onChange={(e) => onAggregationChange(e.target.value as AggregationType)}
              className="rounded bg-white/80 px-1 py-0.5 text-[10px] font-bold text-emerald-900 outline-none"
            >
              {AGGREGATION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          ) : null}
          <span>{normalizeFieldName(f.name)}</span>
          <button
            type="button"
            aria-label={`Gỡ ${f.name}`}
            onClick={() => onRemove(i)}
            className="hover:text-red-600"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
    </div>
  );
}
