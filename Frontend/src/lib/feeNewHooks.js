import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { feeNewList, feeNewPage } from "./feeNewApi";

/** Load a non-paginated list and show one consistent error toast on failure. */
export function useFeeNewList(loader) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const body = await loader();
      setRows(feeNewList(body, []));
    } catch (err) {
      const message = err?.message || "Could not load records";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [loader]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { rows, loading, error, reload };
}

/**
 * Load a paginated endpoint. The caller's loader receives `{page, limit}` and
 * any of its own filters; the hook owns the pagination state.
 */
export function useFeeNewPagedList(loader, { enabled = true } = {}) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    if (!enabled) {
      setRows([]);
      setTotal(0);
      setTotalPages(1);
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const body = await loader({ page, limit });
      const result = feeNewPage(body);
      setRows(result.rows);
      setTotal(result.total);
      setTotalPages(result.totalPages);
      if (result.page && result.page !== page) setPage(result.page);
    } catch (err) {
      const message = err?.message || "Could not load records";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [loader, page, limit, enabled]);

  useEffect(() => {
    reload();
  }, [reload]);

  const goToPage = useCallback((next) => setPage(Math.max(1, Number(next) || 1)), []);
  const changeLimit = useCallback((next) => {
    setLimit(Number(next) || 20);
    setPage(1);
  }, []);

  return { rows, page, limit, total, totalPages, loading, error, reload, goToPage, changeLimit };
}
