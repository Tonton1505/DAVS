import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Database,
  Eye,
  EyeOff,
  GripVertical,
  Link2,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useNavigate, useParams } from "react-router";
import {
  Alert,
  Button,
  Card,
  Dialog,
  FieldPill,
  Input,
  Label,
  PageHeader,
  Select,
} from "../../components/ui";
import {
  datasourceService,
  type DatasourceDto,
  type DiscoveredTableDto,
  type ModelFieldDto,
  type ModelRelationshipDto,
  type ModelTableDto,
} from "../../services/datasource.service";
import { useUIStore } from "../../stores/ui.store";
import {
  formatApiErrorMessage,
  inferRoleFromField,
  normalizeCanonicalDataType,
  VAL_DAT_17_DATA_TYPES,
} from "../../utils/semantic-types";

type JoinType = "RELATIONSHIP" | "INNER" | "LEFT" | "RIGHT" | "FULL" | "BLEND";

const DEFAULT_FALLBACK_DS = "10000000-0000-0000-0000-000000000001";

const INITIAL_TABLES: ModelTableDto[] = [
  {
    id: "DonHang",
    tableName: "DonHang",
    schemaName: "public",
    datasourceId: DEFAULT_FALLBACK_DS,
    columns: ["order_date", "region", "Ma_KH", "sales", "profit"],
  },
  {
    id: "KhachHang",
    tableName: "KhachHang",
    schemaName: "public",
    datasourceId: DEFAULT_FALLBACK_DS,
    columns: ["Ma_KH", "name", "segment"],
  },
];

const INITIAL_FIELDS: ModelFieldDto[] = [
  {
    name: "order_date",
    alias: "Ngày đặt hàng",
    dataType: "DATE",
    role: "DIMENSION",
    sourceTable: "DonHang",
    defaultAggregation: "NONE",
    hidden: false,
  },
  {
    name: "region",
    alias: "Vùng",
    dataType: "GEOGRAPHIC",
    role: "DIMENSION",
    sourceTable: "DonHang",
    defaultAggregation: "NONE",
    hidden: false,
  },
  {
    name: "Ma_KH",
    alias: "Khách hàng",
    dataType: "STRING",
    role: "DIMENSION",
    sourceTable: "DonHang",
    defaultAggregation: "NONE",
    hidden: false,
  },
  {
    name: "sales",
    alias: "Doanh số",
    dataType: "NUMBER",
    role: "MEASURE",
    sourceTable: "DonHang",
    defaultAggregation: "SUM",
    hidden: false,
  },
  {
    name: "profit",
    alias: "Lợi nhuận",
    dataType: "NUMBER",
    role: "MEASURE",
    sourceTable: "DonHang",
    defaultAggregation: "SUM",
    hidden: false,
  },
  {
    name: "Ma_KH",
    alias: "Mã KH",
    dataType: "STRING",
    role: "DIMENSION",
    sourceTable: "KhachHang",
    defaultAggregation: "NONE",
    hidden: false,
  },
];

const INITIAL_RELATIONSHIP: ModelRelationshipDto = {
  id: "rel-1",
  leftTable: "DonHang",
  leftKey: "Ma_KH",
  leftKeyType: "STRING",
  leftDatasourceId: DEFAULT_FALLBACK_DS,
  rightTable: "KhachHang",
  rightKey: "Ma_KH",
  rightKeyType: "STRING",
  rightDatasourceId: DEFAULT_FALLBACK_DS,
  joinType: "RELATIONSHIP",
  operator: "=",
};

function defaultCardPosition(index: number): { x: number; y: number } {
  const col = index % 3;
  const row = Math.floor(index / 3);
  return {
    x: 24 + col * 276,
    y: 24 + row * 210,
  };
}

function getTypeLabel(rawType: string): string {
  const canonical = normalizeCanonicalDataType(rawType);
  return VAL_DAT_17_DATA_TYPES.find((t) => t.value === canonical)?.shortLabel ?? "String";
}

export default function DataModelPage() {
  const nav = useNavigate();
  const params = useParams();
  const hasExplicitRouteId = Boolean(params.id || params.sourceId);
  const datasourceId = params.id ?? params.sourceId ?? DEFAULT_FALLBACK_DS;
  const toast = useUIStore((s) => s.toast);

  const [datasourceName, setDatasourceName] = useState(
    hasExplicitRouteId ? "Đang tải mô hình…" : "Doanh số 2026",
  );
  const [tables, setTables] = useState<ModelTableDto[]>(
    hasExplicitRouteId ? [] : INITIAL_TABLES,
  );
  const [tablePositions, setTablePositions] = useState<Record<string, { x: number; y: number }>>(
    {},
  );
  const [relationships, setRelationships] = useState<ModelRelationshipDto[]>(
    hasExplicitRouteId ? [] : [INITIAL_RELATIONSHIP],
  );
  const [selectedRelIndex, setSelectedRelIndex] = useState(0);
  const [suggestedRelationships, setSuggestedRelationships] = useState<ModelRelationshipDto[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [fields, setFields] = useState<ModelFieldDto[]>(
    hasExplicitRouteId ? [] : INITIAL_FIELDS,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Real table catalog & "+ Thêm bảng" modal
  const [allDatasources, setAllDatasources] = useState<DatasourceDto[]>([]);
  const [tablesByDs, setTablesByDs] = useState<Record<string, DiscoveredTableDto[]>>({});
  const [selectedPickerDsId, setSelectedPickerDsId] = useState<string | null>(null);
  const pickerDatasourceId = selectedPickerDsId ?? datasourceId;
  const [addTableOpen, setAddTableOpen] = useState(false);
  const relIdCounterRef = useRef(1);

  const fetchTablesForDs = useCallback(async (targetDsId: string) => {
    if (!targetDsId || typeof datasourceService.listTables !== "function") return [];
    try {
      const discovered = await datasourceService.listTables(targetDsId);
      if (Array.isArray(discovered)) {
        setTablesByDs((prev) => ({ ...prev, [targetDsId]: discovered }));
        return discovered;
      }
    } catch {
      // Ignore table lookup failures
    }
    return [];
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadInitialModel() {
      try {
        const model = await datasourceService.getModel(datasourceId);
        if (!cancelled && model) {
          if (model.datasourceName) setDatasourceName(model.datasourceName);
          if (model.tables && model.tables.length > 0) {
            setTables(model.tables);
            const nextPos: Record<string, { x: number; y: number }> = {};
            model.tables.forEach((t, i) => {
              nextPos[t.id || t.tableName] = defaultCardPosition(i);
            });
            setTablePositions(nextPos);
          } else {
            setTables([]);
          }
          if (model.fields) {
            setFields(
              model.fields.map((f) => ({
                ...f,
                dataType: normalizeCanonicalDataType(f.dataType),
              })),
            );
          }
          const loadedRels = (model.relationships ?? []).map((r) => ({
            ...r,
            leftKeyType: normalizeCanonicalDataType(r.leftKeyType),
            rightKeyType: normalizeCanonicalDataType(r.rightKeyType),
          }));
          setRelationships(loadedRels);
          setSelectedRelIndex(0);
          setAccepted(loadedRels.length > 0);
          setSuggestedRelationships(model.suggestedRelationships ?? []);
        }
      } catch {
        // Restore offline fallback defaults only when backend/mock is unavailable
        if (!cancelled && hasExplicitRouteId) {
          setDatasourceName("Doanh số 2026");
          setTables(INITIAL_TABLES);
          setFields(INITIAL_FIELDS);
          setRelationships([INITIAL_RELATIONSHIP]);
        }
      }

      if (!cancelled && typeof datasourceService.listTables === "function") {
        try {
          const discovered = await datasourceService.listTables(datasourceId);
          if (!cancelled && Array.isArray(discovered)) {
            setTablesByDs((prev) => ({ ...prev, [datasourceId]: discovered }));
          }
        } catch {
          // Ignore table lookup failures
        }
      }

      if (!cancelled && typeof datasourceService.list === "function") {
        try {
          const dsList = await datasourceService.list();
          if (!cancelled && Array.isArray(dsList)) {
            setAllDatasources(dsList);
            for (const ds of dsList.slice(0, 6)) {
              if (!cancelled && ds.id !== datasourceId) {
                void fetchTablesForDs(ds.id);
              }
            }
          }
        } catch {
          // Ignore catalog lookup failures
        }
      }
    }

    void loadInitialModel();

    return () => {
      cancelled = true;
    };
  }, [datasourceId, hasExplicitRouteId, fetchTablesForDs]);

  const activeRel = relationships[selectedRelIndex] ?? relationships[0] ?? null;

  const relationshipValidationError = useMemo(() => {
    for (const rel of relationships) {
      const leftType = normalizeCanonicalDataType(rel.leftKeyType);
      const rightType = normalizeCanonicalDataType(rel.rightKeyType);
      if (leftType !== rightType) {
        return `[ERR-DAT-06] Hai trường khóa không cùng kiểu dữ liệu (${rel.leftTable}.${rel.leftKey}: ${leftType} ≠ ${rel.rightTable}.${rel.rightKey}: ${rightType}). Vui lòng đổi kiểu một trong hai trường trước khi tạo quan hệ.`;
      }
      const leftDs = rel.leftDatasourceId || datasourceId;
      const rightDs = rel.rightDatasourceId || datasourceId;
      if (rel.joinType === "BLEND" && leftDs === rightDs) {
        return `[ERR-DAT-06] Data Blending (BLEND) chỉ áp dụng cho các bảng từ hai nguồn dữ liệu khác nhau (BUS-DAT-09).`;
      }
    }
    return null;
  }, [relationships, datasourceId]);

  const hasKeyTypeMismatch = Boolean(
    activeRel &&
    normalizeCanonicalDataType(activeRel.leftKeyType) !==
      normalizeCanonicalDataType(activeRel.rightKeyType),
  );

  const catalogEntries = useMemo(() => {
    const entries: Array<{
      datasourceId: string;
      datasourceName: string;
      table: DiscoveredTableDto;
      alreadyAdded: boolean;
    }> = [];
    const seenDs = new Set<string>([datasourceId, ...allDatasources.map((d) => d.id)]);
    for (const dsId of seenDs) {
      const dsName =
        dsId === datasourceId
          ? datasourceName
          : (allDatasources.find((d) => d.id === dsId)?.name ?? dsId);
      for (const tbl of tablesByDs[dsId] ?? []) {
        const alreadyAdded = tables.some(
          (existing) =>
            existing.tableName.toLowerCase() === tbl.tableName.toLowerCase() &&
            (existing.datasourceId || datasourceId) === dsId,
        );
        entries.push({ datasourceId: dsId, datasourceName: dsName, table: tbl, alreadyAdded });
      }
    }
    return entries;
  }, [datasourceId, datasourceName, allDatasources, tablesByDs, tables]);

  const pickerTables = useMemo(
    () => catalogEntries.filter((e) => e.datasourceId === (pickerDatasourceId || datasourceId)),
    [catalogEntries, pickerDatasourceId, datasourceId],
  );

  function getTableColumns(tableName: string): string[] {
    const fromCanvas = tables.find((t) => t.tableName.toLowerCase() === tableName.toLowerCase());
    if (fromCanvas && fromCanvas.columns.length > 0) return fromCanvas.columns;
    return fields
      .filter((f) => f.sourceTable.toLowerCase() === tableName.toLowerCase())
      .map((f) => f.name);
  }

  function findFieldType(tableName: string, columnName: string): string {
    const field = fields.find(
      (f) =>
        f.sourceTable.toLowerCase() === tableName.toLowerCase() &&
        f.name.toLowerCase() === columnName.toLowerCase(),
    );
    if (field) return normalizeCanonicalDataType(field.dataType);
    for (const list of Object.values(tablesByDs)) {
      const tbl = list.find((t) => t.tableName.toLowerCase() === tableName.toLowerCase());
      const col = tbl?.columns.find((c) => c.name.toLowerCase() === columnName.toLowerCase());
      if (col) return normalizeCanonicalDataType(col.dataType);
    }
    return "STRING";
  }

  function updateField(index: number, patch: Partial<ModelFieldDto>) {
    setFields((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  }

  function updateActiveRelationship(patch: Partial<ModelRelationshipDto>) {
    setRelationships((prev) =>
      prev.map((rel, idx) => (idx === selectedRelIndex ? { ...rel, ...patch } : rel)),
    );
  }

  function handleCastKeyTypesToMatch() {
    if (!activeRel) return;
    const leftType = normalizeCanonicalDataType(activeRel.leftKeyType);
    updateActiveRelationship({ rightKeyType: leftType });
    setErrorMessage(null);
    toast(
      `Đã ép kiểu khóa ${activeRel.rightTable}.${activeRel.rightKey} sang ${getTypeLabel(leftType)}`,
    );
  }

  function handleAddTableToCanvas(
    discovered: DiscoveredTableDto,
    sourceDsId: string,
    dropPos?: { x: number; y: number },
  ) {
    const exists = tables.some(
      (t) =>
        t.tableName.toLowerCase() === discovered.tableName.toLowerCase() &&
        (t.datasourceId || datasourceId) === sourceDsId,
    );
    if (exists) {
      toast(`Bảng "${discovered.tableName}" đã có trên vùng mô hình hóa`);
      return;
    }

    const tableId =
      sourceDsId === datasourceId
        ? discovered.tableName
        : `${discovered.tableName}-${sourceDsId.slice(0, 6)}`;
    const nextTable: ModelTableDto = {
      id: tableId,
      tableName: discovered.tableName,
      schemaName: discovered.schemaName || "public",
      datasourceId: sourceDsId,
      columns: discovered.columns.map((c) => c.name),
    };

    const nextTables = [...tables, nextTable];
    setTables(nextTables);
    setTablePositions((prev) => ({
      ...prev,
      [tableId]: dropPos ?? defaultCardPosition(nextTables.length - 1),
    }));

    const existingFieldKeys = new Set(
      fields.map((f) => `${f.sourceTable.toLowerCase()}.${f.name.toLowerCase()}`),
    );
    const addedFields: ModelFieldDto[] = [];
    for (const col of discovered.columns) {
      const key = `${discovered.tableName.toLowerCase()}.${col.name.toLowerCase()}`;
      if (!existingFieldKeys.has(key)) {
        const canonical = normalizeCanonicalDataType(col.dataType);
        const role = inferRoleFromField(col.name, canonical);
        addedFields.push({
          name: col.name,
          alias: col.name,
          sourceTable: discovered.tableName,
          dataType: canonical,
          role,
          defaultAggregation: role === "MEASURE" ? "SUM" : "NONE",
          hidden: false,
        });
      }
    }
    if (addedFields.length > 0) {
      setFields((prev) => [...prev, ...addedFields]);
    }

    // Automatically wire a starter relationship if joining with an existing table
    if (tables.length >= 1) {
      const anchor = tables[0];
      const anchorCols = anchor.columns;
      const matchedLeft =
        anchorCols.find((lc) =>
          discovered.columns.some((rc) => rc.name.toLowerCase() === lc.toLowerCase()),
        ) ??
        anchorCols[0] ??
        "";
      const matchedRight =
        discovered.columns.find((rc) => rc.name.toLowerCase() === matchedLeft.toLowerCase())
          ?.name ??
        discovered.columns[0]?.name ??
        "";
      if (matchedLeft && matchedRight) {
        const newRel: ModelRelationshipDto = {
          id: `rel-${++relIdCounterRef.current}`,
          leftTable: anchor.tableName,
          leftKey: matchedLeft,
          leftKeyType: findFieldType(anchor.tableName, matchedLeft),
          leftDatasourceId: anchor.datasourceId || datasourceId,
          rightTable: nextTable.tableName,
          rightKey: matchedRight,
          rightKeyType: normalizeCanonicalDataType(
            discovered.columns.find((c) => c.name === matchedRight)?.dataType ?? "STRING",
          ),
          rightDatasourceId: sourceDsId,
          joinType: sourceDsId !== (anchor.datasourceId || datasourceId) ? "BLEND" : "RELATIONSHIP",
          operator: "=",
        };
        setRelationships((prev) => {
          const nextRels = [...prev, newRel];
          setSelectedRelIndex(nextRels.length - 1);
          return nextRels;
        });
      }
    }

    setAddTableOpen(false);
    toast(`Đã thêm bảng "${discovered.tableName}" vào mô hình`);
  }

  function handleRemoveTable(table: ModelTableDto) {
    if (tables.length <= 1) return;
    setTables((prev) => prev.filter((t) => t.id !== table.id));
    setFields((prev) =>
      prev.filter((f) => f.sourceTable.toLowerCase() !== table.tableName.toLowerCase()),
    );
    setRelationships((prev) =>
      prev.filter(
        (r) =>
          r.leftTable.toLowerCase() !== table.tableName.toLowerCase() &&
          r.rightTable.toLowerCase() !== table.tableName.toLowerCase(),
      ),
    );
    setSelectedRelIndex(0);
  }

  function handleCreateBlankRelationship() {
    if (tables.length < 2) return;
    const left = tables[0];
    const right = tables[1];
    const leftKey = left.columns[0] ?? "";
    const rightKey = right.columns[0] ?? "";
    const leftDs = left.datasourceId || datasourceId;
    const rightDs = right.datasourceId || datasourceId;
    const nextRel: ModelRelationshipDto = {
      id: `rel-${++relIdCounterRef.current}`,
      leftTable: left.tableName,
      leftKey,
      leftKeyType: findFieldType(left.tableName, leftKey),
      leftDatasourceId: leftDs,
      rightTable: right.tableName,
      rightKey,
      rightKeyType: findFieldType(right.tableName, rightKey),
      rightDatasourceId: rightDs,
      joinType: leftDs !== rightDs ? "BLEND" : "RELATIONSHIP",
      operator: "=",
    };
    setRelationships((prev) => {
      const next = [...prev, nextRel];
      setSelectedRelIndex(next.length - 1);
      return next;
    });
  }

  function handleCanvasDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(16, Math.round(e.clientX - rect.left - 110));
    const y = Math.max(16, Math.round(e.clientY - rect.top - 24));

    const addPayload = e.dataTransfer.getData("application/x-davs-table");
    if (addPayload) {
      try {
        const parsed = JSON.parse(addPayload) as {
          datasourceId: string;
          table: DiscoveredTableDto;
        };
        handleAddTableToCanvas(parsed.table, parsed.datasourceId, { x, y });
      } catch {
        // Ignore malformed drag payload
      }
      return;
    }

    const moveId = e.dataTransfer.getData("application/x-davs-move-table");
    if (moveId) {
      setTablePositions((prev) => ({ ...prev, [moveId]: { x, y } }));
    }
  }

  async function handleAcceptSuggestion() {
    setAccepted(true);
    try {
      const fetched = await datasourceService.suggestRelationships(datasourceId);
      if (fetched && fetched.length > 0) {
        const normalized = {
          ...fetched[0],
          leftKeyType: normalizeCanonicalDataType(fetched[0].leftKeyType),
          rightKeyType: normalizeCanonicalDataType(fetched[0].rightKeyType),
        };
        setRelationships((prev) => (prev.length > 0 ? prev : [normalized]));
        setSuggestedRelationships(fetched);
      }
    } catch {
      // Fallback to currently displayed suggestion
    }
    toast("Đã chấp nhận gợi ý quan hệ");
  }

  async function handleSaveModel() {
    if (relationshipValidationError) {
      setErrorMessage(relationshipValidationError);
      toast(relationshipValidationError, "error");
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    try {
      const saved = await datasourceService.saveModel(datasourceId, {
        tables,
        relationships,
        fields,
      });
      if (saved?.tables) setTables(saved.tables);
      if (saved?.fields) {
        setFields(
          saved.fields.map((f) => ({
            ...f,
            dataType: normalizeCanonicalDataType(f.dataType),
          })),
        );
      }
      toast("Đã lưu mô hình dữ liệu");
    } catch (err) {
      const formatted = formatApiErrorMessage(err, "Không thể lưu mô hình dữ liệu");
      setErrorMessage(formatted.message);
      toast(formatted.message, "error");
    } finally {
      setSaving(false);
    }
  }

  const displayedSuggestion = suggestedRelationships[0] ?? null;

  return (
    <>
      <PageHeader
        title="Mô hình dữ liệu"
        eyebrow={
          <span className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => nav("/datasources")}
              className="inline-flex items-center gap-1 hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" />
              Nguồn dữ liệu
            </button>
            <span>›</span>
            <span>{datasourceName}</span>
          </span>
        }
        actions={
          <>
            <Button onClick={() => nav(`/datasources/${datasourceId}/prep`)}>
              <SlidersHorizontal className="size-4" />
              Chuẩn bị dữ liệu
            </Button>
            <Button onClick={() => setAddTableOpen(true)}>
              <Plus className="size-4" />
              Thêm bảng
            </Button>
            <Button variant="primary" disabled={saving} onClick={() => void handleSaveModel()}>
              <Save className="size-4" />
              {saving ? "Đang lưu…" : "Lưu mô hình"}
            </Button>
          </>
        }
      />

      {(relationshipValidationError || errorMessage) && (
        <div className="mb-4">
          <Alert role="alert">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{errorMessage ?? relationshipValidationError}</span>
              {hasKeyTypeMismatch && activeRel && (
                <Button className="h-8 px-2 text-xs" onClick={handleCastKeyTypesToMatch}>
                  Ép kiểu tự động sang {getTypeLabel(activeRel.leftKeyType)}
                </Button>
              )}
            </div>
          </Alert>
        </div>
      )}

      {/* Draggable Table Palette + Canvas */}
      <Card className="mb-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold">
              Bảng khả dụng (kéo vào canvas hoặc bấm + Thêm)
            </div>
            <div className="text-xs text-muted-foreground">
              Chọn bảng từ nguồn dữ liệu hiện tại hoặc nguồn khác để tạo Join / Blend.
            </div>
          </div>
          {allDatasources.length > 0 && (
            <Select
              aria-label="Nguồn bảng khả dụng"
              className="h-9 text-xs"
              value={pickerDatasourceId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedPickerDsId(nextId);
                if (!tablesByDs[nextId]) void fetchTablesForDs(nextId);
              }}
            >
              {allDatasources.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.id === datasourceId ? `${ds.name} (Hiện tại)` : ds.name}
                </option>
              ))}
            </Select>
          )}
        </div>

        {pickerTables.length === 0 ? (
          <div className="rounded-lg border border-dashed bg-muted/40 p-3 text-xs text-muted-foreground">
            {catalogEntries.length === 0
              ? "Không có bảng bổ sung khả dụng ngoài các bảng đang hiển thị trên canvas. Bạn có thể bấm “+ Thêm bảng” để chọn từ các nguồn dữ liệu đã kết nối."
              : "Tất cả bảng của nguồn này đã được đưa lên canvas. Chọn nguồn khác hoặc bấm “+ Thêm bảng”."}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {pickerTables.map((item) => (
              <div
                key={`${item.datasourceId}:${item.table.tableName}`}
                draggable={!item.alreadyAdded}
                onDragStart={(e) => {
                  e.dataTransfer.setData(
                    "application/x-davs-table",
                    JSON.stringify({ datasourceId: item.datasourceId, table: item.table }),
                  );
                  e.dataTransfer.effectAllowed = "copy";
                }}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                  item.alreadyAdded
                    ? "bg-muted text-muted-foreground"
                    : "cursor-grab bg-white hover:border-primary"
                }`}
              >
                <GripVertical className="size-3.5 text-muted-foreground" />
                <Database className="size-3.5" />
                <span className="font-medium">{item.table.tableName}</span>
                <span className="text-[11px] text-muted-foreground">
                  ({item.table.columns.length} cột)
                </span>
                {!item.alreadyAdded && (
                  <button
                    type="button"
                    aria-label={`Thêm bảng ${item.table.tableName}`}
                    onClick={() => handleAddTableToCanvas(item.table, item.datasourceId)}
                    className="ml-1 rounded bg-primary-tint px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary hover:text-white"
                  >
                    + Thêm
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <div
        data-testid="model-canvas"
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleCanvasDrop}
        className="dot-grid relative min-h-80 overflow-x-auto rounded-xl border bg-muted p-6"
      >
        {tables.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center text-center text-sm text-muted-foreground">
            <p>Chưa có bảng nào trong mô hình.</p>
            <Button className="mt-3" onClick={() => setAddTableOpen(true)}>
              <Plus className="size-4" />
              Thêm bảng từ nguồn dữ liệu
            </Button>
          </div>
        ) : (
          <div className="relative min-h-72 min-w-[680px]">
            {tables.map((tbl, tIdx) => {
              const pos = tablePositions[tbl.id || tbl.tableName] ?? defaultCardPosition(tIdx);
              const tableFields = fields.filter(
                (f) => f.sourceTable.toLowerCase() === tbl.tableName.toLowerCase(),
              );
              const colsToRender =
                tbl.columns.length > 0 ? tbl.columns : tableFields.map((f) => f.name);
              const isExternal = Boolean(tbl.datasourceId) && tbl.datasourceId !== datasourceId;

              return (
                <div
                  key={tbl.id || `${tbl.tableName}-${tIdx}`}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      "application/x-davs-move-table",
                      tbl.id || tbl.tableName,
                    );
                  }}
                  style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
                  className="absolute w-60 cursor-move"
                >
                  <Card className="shadow-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <b className="text-sm">{tbl.tableName}</b>
                        <div className="text-[10px] text-muted-foreground">
                          {tbl.schemaName || "public"}
                          {isExternal ? " · Nguồn ngoài (Blend)" : ""}
                        </div>
                      </div>
                      {tables.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Gỡ bảng ${tbl.tableName}`}
                          onClick={() => handleRemoveTable(tbl)}
                          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-primary"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="mt-2.5 max-h-28 space-y-1 overflow-y-auto text-xs">
                      {colsToRender.map((colName) => (
                        <div key={colName} className="flex items-center justify-between gap-2">
                          <span className="truncate">{colName}</span>
                          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            {getTypeLabel(findFieldType(tbl.tableName, colName))}
                          </span>
                        </div>
                      ))}
                    </div>
                  </Card>
                </div>
              );
            })}
          </div>
        )}

        {displayedSuggestion && (
          <div className="mt-4 flex justify-center">
            <div className="w-80 rounded-lg border bg-white p-3 text-xs shadow-sm">
              <div className="flex justify-between">
                <b>Quan hệ được gợi ý</b>
                <span className="rounded bg-muted px-2 py-0.5">Gợi ý</span>
              </div>
              <div className="my-2">
                {displayedSuggestion.leftTable}.{displayedSuggestion.leftKey} ={" "}
                {displayedSuggestion.rightTable}.{displayedSuggestion.rightKey}
              </div>
              <Button
                variant={accepted ? "secondary" : "primary"}
                className="w-full"
                onClick={() => void handleAcceptSuggestion()}
              >
                {accepted && <Check className="size-4" />}
                {accepted ? "Đã chấp nhận" : "Chấp nhận gợi ý"}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Active Relationship / Join Editor */}
      {tables.length >= 2 && (
        <Card className="mt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <Link2 className="size-4" />
              <span>Cấu hình quan hệ &amp; Khóa Join</span>
            </div>
            <div className="flex items-center gap-2">
              {relationships.length > 1 && (
                <Select
                  aria-label="Chọn quan hệ"
                  className="h-8 text-xs"
                  value={String(selectedRelIndex)}
                  onChange={(e) => setSelectedRelIndex(Number(e.target.value))}
                >
                  {relationships.map((rel, idx) => (
                    <option key={rel.id || idx} value={idx}>
                      {rel.leftTable}.{rel.leftKey} = {rel.rightTable}.{rel.rightKey}
                    </option>
                  ))}
                </Select>
              )}
              <Button className="h-8 px-2.5 text-xs" onClick={handleCreateBlankRelationship}>
                <Plus className="size-3.5" />
                Thêm quan hệ
              </Button>
            </div>
          </div>

          {!activeRel ? (
            <div className="text-xs text-muted-foreground">
              Chưa có quan hệ nào giữa các bảng. Bấm &ldquo;Thêm quan hệ&rdquo; để kết nối bảng.
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-lg border p-3">
                <div className="mb-2 text-xs font-semibold">Bảng trái</div>
                <div className="space-y-2">
                  <Select
                    aria-label="Bảng trái"
                    className="h-8 w-full text-xs"
                    value={activeRel.leftTable}
                    onChange={(e) => {
                      const nextTable = e.target.value;
                      const cols = getTableColumns(nextTable);
                      const nextKey = cols[0] ?? "";
                      const found = tables.find((t) => t.tableName === nextTable);
                      updateActiveRelationship({
                        leftTable: nextTable,
                        leftDatasourceId: found?.datasourceId || datasourceId,
                        leftKey: nextKey,
                        leftKeyType: findFieldType(nextTable, nextKey),
                      });
                    }}
                  >
                    {tables.map((t) => (
                      <option key={`left-${t.id || t.tableName}`} value={t.tableName}>
                        {t.tableName}
                      </option>
                    ))}
                  </Select>
                  <div className="grid grid-cols-2 gap-2">
                    <Select
                      aria-label="Khóa trái"
                      className="h-8 text-xs"
                      value={activeRel.leftKey}
                      onChange={(e) => {
                        const col = e.target.value;
                        updateActiveRelationship({
                          leftKey: col,
                          leftKeyType: findFieldType(activeRel.leftTable, col),
                        });
                      }}
                    >
                      {getTableColumns(activeRel.leftTable).map((col) => (
                        <option key={col} value={col}>
                          {col}
                        </option>
                      ))}
                      {!getTableColumns(activeRel.leftTable).includes(activeRel.leftKey) &&
                        activeRel.leftKey && (
                          <option value={activeRel.leftKey}>{activeRel.leftKey}</option>
                        )}
                    </Select>
                    <Select
                      aria-label="Kiểu khóa trái"
                      value={normalizeCanonicalDataType(activeRel.leftKeyType)}
                      onChange={(e) => updateActiveRelationship({ leftKeyType: e.target.value })}
                      className="h-8 px-2 py-0 text-xs"
                    >
                      {VAL_DAT_17_DATA_TYPES.map((dt) => (
                        <option key={dt.value} value={dt.value}>
                          {dt.shortLabel}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-center rounded-lg border bg-muted/40 p-3">
                <div className="mb-1 text-center text-xs font-semibold">Loại quan hệ</div>
                <Select
                  aria-label="Loại quan hệ"
                  value={activeRel.joinType}
                  onChange={(e) =>
                    updateActiveRelationship({
                      joinType: e.target.value as JoinType,
                    })
                  }
                  className="h-9 bg-white text-xs"
                >
                  <option value="RELATIONSHIP">Relationship (Mềm)</option>
                  <option value="INNER">Inner Join</option>
                  <option value="LEFT">Left Join</option>
                  <option value="RIGHT">Right Join</option>
                  <option value="FULL">Full Outer Join</option>
                  <option value="BLEND">Data Blending</option>
                </Select>
              </div>

              <div className="rounded-lg border p-3">
                <div className="mb-2 text-xs font-semibold">Bảng phải</div>
                <div className="space-y-2">
                  <Select
                    aria-label="Bảng phải"
                    className="h-8 w-full text-xs"
                    value={activeRel.rightTable}
                    onChange={(e) => {
                      const nextTable = e.target.value;
                      const cols = getTableColumns(nextTable);
                      const nextKey = cols[0] ?? "";
                      const found = tables.find((t) => t.tableName === nextTable);
                      updateActiveRelationship({
                        rightTable: nextTable,
                        rightDatasourceId: found?.datasourceId || datasourceId,
                        rightKey: nextKey,
                        rightKeyType: findFieldType(nextTable, nextKey),
                      });
                    }}
                  >
                    {tables.map((t) => (
                      <option key={`right-${t.id || t.tableName}`} value={t.tableName}>
                        {t.tableName}
                      </option>
                    ))}
                  </Select>
                  <div className="grid grid-cols-2 gap-2">
                    <Select
                      aria-label="Khóa phải"
                      className="h-8 text-xs"
                      value={activeRel.rightKey}
                      onChange={(e) => {
                        const col = e.target.value;
                        updateActiveRelationship({
                          rightKey: col,
                          rightKeyType: findFieldType(activeRel.rightTable, col),
                        });
                      }}
                    >
                      {getTableColumns(activeRel.rightTable).map((col) => (
                        <option key={col} value={col}>
                          {col}
                        </option>
                      ))}
                      {!getTableColumns(activeRel.rightTable).includes(activeRel.rightKey) &&
                        activeRel.rightKey && (
                          <option value={activeRel.rightKey}>{activeRel.rightKey}</option>
                        )}
                    </Select>
                    <Select
                      aria-label="Kiểu khóa phải"
                      value={normalizeCanonicalDataType(activeRel.rightKeyType)}
                      onChange={(e) => updateActiveRelationship({ rightKeyType: e.target.value })}
                      className="h-8 px-2 py-0 text-xs"
                    >
                      {VAL_DAT_17_DATA_TYPES.map((dt) => (
                        <option key={dt.value} value={dt.value}>
                          {dt.shortLabel}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
              </div>
            </div>
          )}
        </Card>
      )}

      <Card className="mt-4 overflow-x-auto">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold">Trường dữ liệu ({fields.length} trường · VAL-DAT-17)</div>
          <span className="text-xs text-muted-foreground">
            Hỗ trợ 6 kiểu: String, Number, Date, Date &amp; Time, Boolean, Geographic
          </span>
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-muted text-xs">
            <tr>
              {[
                "Tên hiển thị",
                "Kiểu dữ liệu",
                "Vai trò",
                "Hàm tổng hợp",
                "Bảng nguồn",
                "Hiển thị",
              ].map((x) => (
                <th key={x} className="p-3">
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fields.map((f, idx) => {
              const isDimension = f.role === "DIMENSION";
              const canonicalType = normalizeCanonicalDataType(f.dataType);
              return (
                <tr
                  key={`${f.sourceTable}.${f.name}.${idx}`}
                  className={`border-t ${f.hidden ? "opacity-50" : ""}`}
                >
                  <td className="p-3 font-medium">
                    <Input
                      aria-label={`Tên hiển thị ${f.name}`}
                      value={f.alias}
                      onChange={(e) => updateField(idx, { alias: e.target.value })}
                      className="max-w-48"
                    />
                  </td>
                  <td className="p-3">
                    <Select
                      aria-label={`Kiểu dữ liệu ${f.alias}`}
                      value={canonicalType}
                      onChange={(e) => updateField(idx, { dataType: e.target.value })}
                    >
                      {VAL_DAT_17_DATA_TYPES.map((dt) => (
                        <option key={dt.value} value={dt.value}>
                          {dt.shortLabel}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <Select
                        aria-label={`Vai trò ${f.alias}`}
                        value={f.role}
                        onChange={(e) => {
                          const nextRole = e.target.value as "DIMENSION" | "MEASURE";
                          updateField(idx, {
                            role: nextRole,
                            defaultAggregation: nextRole === "MEASURE" ? "SUM" : "NONE",
                          });
                        }}
                      >
                        <option value="DIMENSION">Dimension</option>
                        <option value="MEASURE">Measure</option>
                      </Select>
                      <span
                        data-testid={`pill-${idx}`}
                        style={{
                          backgroundColor: isDimension ? "#EFF6FF" : "#F0FDF4",
                          color: isDimension ? "#2563EB" : "#16A34A",
                          borderColor: isDimension ? "#BFDBFE" : "#BBF7D0",
                        }}
                        className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                      >
                        {f.alias}
                      </span>
                      <span className="sr-only">
                        <FieldPill name={f.alias} kind={isDimension ? "dimension" : "measure"} />
                      </span>
                    </div>
                  </td>
                  <td className="p-3">
                    <Select
                      aria-label={`Tổng hợp ${f.alias}`}
                      value={f.defaultAggregation}
                      onChange={(e) => updateField(idx, { defaultAggregation: e.target.value })}
                    >
                      <option value="NONE">Không</option>
                      <option value="SUM">SUM</option>
                      <option value="AVG">AVG</option>
                      <option value="COUNT">COUNT</option>
                      <option value="MIN">MIN</option>
                      <option value="MAX">MAX</option>
                    </Select>
                  </td>
                  <td className="p-3">{f.sourceTable}</td>
                  <td className="p-3">
                    <Button
                      className="h-8 px-2 text-xs"
                      aria-label={f.hidden ? `Hiện ${f.alias}` : `Ẩn ${f.alias}`}
                      onClick={() => updateField(idx, { hidden: !f.hidden })}
                    >
                      {f.hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      {/* "+ Thêm bảng" Dialog */}
      <Dialog
        open={addTableOpen}
        onOpenChange={setAddTableOpen}
        title="Thêm bảng vào mô hình dữ liệu"
        description="Chọn bảng thực tế từ nguồn dữ liệu hiện tại hoặc nguồn dữ liệu khác để đưa vào canvas mô hình."
        className="max-w-2xl"
      >
        <div className="space-y-4">
          {allDatasources.length > 0 && (
            <div>
              <Label htmlFor="picker-ds-select">Nguồn dữ liệu</Label>
              <Select
                id="picker-ds-select"
                aria-label="Chọn nguồn dữ liệu"
                className="w-full"
                value={pickerDatasourceId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedPickerDsId(nextId);
                  if (!tablesByDs[nextId]) void fetchTablesForDs(nextId);
                }}
              >
                {allDatasources.map((ds) => (
                  <option key={ds.id} value={ds.id}>
                    {ds.name} ({ds.connectorType})
                  </option>
                ))}
              </Select>
            </div>
          )}

          {pickerTables.length === 0 ? (
            <div className="rounded-lg border border-dashed bg-muted/40 p-6 text-center text-sm text-muted-foreground">
              <p>Chưa tìm thấy bảng nào khả dụng trong nguồn dữ liệu này.</p>
              <Button
                className="mt-3"
                onClick={() => {
                  setAddTableOpen(false);
                  nav("/datasources/new");
                }}
              >
                <Plus className="size-4" />
                Kết nối nguồn dữ liệu mới
              </Button>
            </div>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {pickerTables.map((entry) => (
                <div
                  key={`${entry.datasourceId}:${entry.table.tableName}`}
                  className="flex items-center justify-between gap-3 rounded-lg border p-3"
                >
                  <div>
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <Database className="size-4" />
                      <span>{entry.table.tableName}</span>
                      <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-normal">
                        {entry.table.schemaName || "public"}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {entry.table.columns.length} cột (
                      {entry.table.columns.map((c) => c.name).join(", ")}) ·{" "}
                      {(entry.table.rowCount ?? 0).toLocaleString("vi-VN")} dòng
                    </div>
                  </div>
                  <Button
                    variant={entry.alreadyAdded ? "secondary" : "primary"}
                    disabled={entry.alreadyAdded}
                    onClick={() => handleAddTableToCanvas(entry.table, entry.datasourceId)}
                  >
                    {entry.alreadyAdded ? (
                      <>
                        <Check className="size-4" />
                        Đã thêm
                      </>
                    ) : (
                      <>
                        <Plus className="size-4" />
                        Thêm vào mô hình
                      </>
                    )}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Dialog>
    </>
  );
}
