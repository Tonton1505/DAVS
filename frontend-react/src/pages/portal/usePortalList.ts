import { useEffect, useMemo, useState } from "react";
import { isHttp404Error } from "../../services/portal.service";
import { formatApiErrorMessage } from "../../utils/semantic-types";

export function usePortalList<T extends { resourceType?: string | null }>({
  fetcher,
  fallbackErrorMessage,
  matchesQuery,
}: {
  fetcher: () => Promise<T[]>;
  fallbackErrorMessage: string;
  matchesQuery: (item: T, normalizedQuery: string) => boolean;
}) {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetcher()
      .then((data) => {
        if (!cancelled) {
          setItems(Array.isArray(data) ? data : []);
          setError(null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (isHttp404Error(err)) {
          setItems([]);
          setError(null);
          return;
        }
        setItems([]);
        setError(formatApiErrorMessage(err, fallbackErrorMessage).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetcher, fallbackErrorMessage, reloadNonce]);

  const reload = () => {
    setLoading(true);
    setReloadNonce((n) => n + 1);
  };

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      const upperType = (item.resourceType ?? "").trim().toUpperCase();
      if (typeFilter !== "ALL" && upperType !== typeFilter) return false;
      return !q || matchesQuery(item, q);
    });
  }, [items, matchesQuery, query, typeFilter]);

  const resetFilters = () => {
    setQuery("");
    setTypeFilter("ALL");
  };

  return {
    items,
    setItems,
    filteredItems,
    loading,
    error,
    setError,
    query,
    setQuery,
    typeFilter,
    setTypeFilter,
    reload,
    resetFilters,
  };
}
