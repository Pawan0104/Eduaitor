import React, { useCallback } from "react";
import { feeNewApi } from "../lib/feeNewApi";
import { useFeeNewPagedList } from "../lib/feeNewHooks";
import { actorLabel, idOf } from "../lib/feeNewUtils";
import {
  FeeNewCard,
  FeeNewPager,
  FeeNewPill,
  FeeNewState,
  FeeNewTable,
} from "./FeeNewUI";

export default function FeeNewAudit() {
  const loader = useCallback(({ page, limit }) => feeNewApi.listAudit({ page, limit }), []);
  const audit = useFeeNewPagedList(loader);

  return (
    <FeeNewCard title="Audit Trail" description="Server-paginated log of every change made in the new fee workspace.">
      <FeeNewTable headers={["Timestamp", "Actor", "Action", "Entity", "Details"]}>
        {audit.rows.map((row, index) => (
          <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 text-slate-500">
              {String(row.createdAt || row.timestamp || row.at || "").replace("T", " ").slice(0, 19) || "—"}
            </td>
            <td className="px-3 py-2.5 font-semibold text-slate-800">
              {row.actorName ||
                row.userName ||
                actorLabel(row.actor, "") ||
                idOf(row.actorId) ||
                "System"}
            </td>
            <td className="px-3 py-2.5"><FeeNewPill tone="indigo">{row.action || row.event || "—"}</FeeNewPill></td>
            <td className="px-3 py-2.5">{row.entity || row.entityType || row.module || "—"}</td>
            <td className="px-3 py-2.5 text-slate-500 max-w-[420px] truncate">
              {typeof row.details === "string"
                ? row.details
                : row.details || row.description || row.message
                  ? JSON.stringify(row.details || row.description || row.message)
                  : "—"}
            </td>
          </tr>
        ))}
      </FeeNewTable>
      <FeeNewState loading={audit.loading} empty={!audit.loading && audit.rows.length === 0} emptyText="No audit entries found." />
      <FeeNewPager
        page={audit.page}
        limit={audit.limit}
        total={audit.total}
        totalPages={audit.totalPages}
        onPage={audit.goToPage}
        onLimit={audit.changeLimit}
      />
    </FeeNewCard>
  );
}
