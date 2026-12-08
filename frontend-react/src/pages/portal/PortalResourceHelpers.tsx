import type { ReactNode } from "react";
import { FileSpreadsheet, Folder, LayoutDashboard, RefreshCw, Search } from "lucide-react";
import { Alert, Button, Input, Select } from "../../components/ui";

export function PortalResourceIcon({ resourceType }: { resourceType?: string | null }) {
  const upper = (resourceType ?? "").trim().toUpperCase();
  if (upper === "PROJECT") {
    return (
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
        <Folder className="size-5" />
      </span>
    );
  }
  if (upper === "DASHBOARD") {
    return (
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-primary">
        <LayoutDashboard className="size-5" />
      </span>
    );
  }
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
      <FileSpreadsheet className="size-5" />
    </span>
  );
}

export function PortalErrorBanner({
  error,
  onRetry,
}: {
  error: string | null;
  onRetry: () => void;
}) {
  if (!error) return null;
  return (
    <div className="mb-4">
      <Alert role="alert">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{error}</span>
          <Button type="button" variant="secondary" onClick={onRetry}>
            Thử lại
          </Button>
        </div>
      </Alert>
    </div>
  );
}

export function PortalFilterBar({
  query,
  onQueryChange,
  searchPlaceholder,
  typeFilter,
  onTypeFilterChange,
  typeOptions,
  onRefresh,
  loading,
  extra,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  searchPlaceholder: string;
  typeFilter: string;
  onTypeFilterChange: (value: string) => void;
  typeOptions: Array<{ value: string; label: string }>;
  onRefresh: () => void;
  loading?: boolean;
  extra?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div className="relative min-w-60 flex-1">
        <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
        <Input
          className="pl-9"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={searchPlaceholder}
        />
      </div>
      <Select
        aria-label="Lọc theo loại nội dung"
        value={typeFilter}
        onChange={(e) => onTypeFilterChange(e.target.value)}
      >
        {typeOptions.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </Select>
      {extra}
      <Button type="button" variant="secondary" disabled={loading} onClick={onRefresh}>
        <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
        Làm mới
      </Button>
    </div>
  );
}
