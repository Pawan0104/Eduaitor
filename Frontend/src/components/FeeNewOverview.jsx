import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  BadgePercent,
  BookOpen,
  Bus,
  CircleDollarSign,
  Clock3,
  GraduationCap,
  Layers3,
  Receipt,
  Users,
} from "lucide-react";
import { feeNewApi, feeNewPage } from "../lib/feeNewApi";
import { FeeNewButton, FeeNewCard, FeeNewStat } from "./FeeNewUI";

const LINKS = [
  { label: "Configure fee heads", tab: "configuration", screen: "heads" },
  { label: "Create a structure", tab: "configuration", screen: "structure" },
  { label: "Assign fees to a student", tab: "student-fees", screen: "assignments" },
  { label: "Generate dues", tab: "student-fees", screen: "dues" },
  { label: "Collect a payment", tab: "collection", screen: "collect" },
  { label: "View daily report", tab: "reports" },
];

export default function FeeNewOverview({ meta, session, onNavigate }) {
  const [counts, setCounts] = useState({ pending: null, overdue: null, collections: null });

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      feeNewApi.listDues({ status: "pending", page: 1, limit: 1 }),
      feeNewApi.listDues({ status: "overdue", page: 1, limit: 1 }),
      feeNewApi.listCollections({ page: 1, limit: 1 }),
    ]).then(([pending, overdue, collections]) => {
      if (!active) return;
      const totalOf = (result) =>
        result.status === "fulfilled" ? feeNewPage(result.value).total : null;
      setCounts({
        pending: totalOf(pending),
        overdue: totalOf(overdue),
        collections: totalOf(collections),
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const count = (rows) => (Array.isArray(rows) ? rows.length : 0);

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        <FeeNewStat label="Students" value={count(meta.students)} icon={Users} hint="Available for assignment" />
        <FeeNewStat label="Fee categories" value={count(meta.categories)} icon={Layers3} tone="slate" />
        <FeeNewStat label="Fee heads" value={count(meta.heads)} icon={Receipt} />
        <FeeNewStat label="Structure versions" value={count(meta.structures)} icon={BookOpen} />
        <FeeNewStat label="Installment plans" value={count(meta.plans)} icon={Clock3} tone="amber" />
        <FeeNewStat label="Discount rules" value={count(meta.discountRules)} icon={BadgePercent} tone="slate" />
        <FeeNewStat label="Service enrollments" value={count(meta.enrollments)} icon={Bus} tone="indigo" />
        <FeeNewStat label="Collections" value={counts.collections ?? "—"} icon={CircleDollarSign} tone="green" />
        <FeeNewStat label="Pending dues" value={counts.pending ?? "—"} icon={GraduationCap} tone="amber" />
        <FeeNewStat label="Overdue dues" value={counts.overdue ?? "—"} icon={Clock3} tone="red" />
      </section>

      <div className="grid lg:grid-cols-2 gap-4">
        <FeeNewCard
          title="Getting started"
          description={`Configuration, assignment, dues and collection for ${session || "the active academic session"}.`}
        >
          <div className="grid sm:grid-cols-2 gap-2">
            {LINKS.map((link) => (
              <button
                key={link.label}
                type="button"
                onClick={() => onNavigate(link.tab, link.screen)}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-left text-xs font-semibold text-slate-700 hover:border-[#4834b8]/40 hover:bg-indigo-50/40 cursor-pointer"
              >
                {link.label}
                <ArrowRight size={13} className="text-[#4834b8]" />
              </button>
            ))}
          </div>
        </FeeNewCard>

        <FeeNewCard title="Workspace notes" description="How this workspace differs from the legacy fee screens.">
          <ul className="space-y-2 text-xs text-slate-600 list-disc pl-4">
            <li>Fee categories and fee heads are maintained as separate masters.</li>
            <li>Structure versions must be published before student assignment.</li>
            <li>Collections can be combined or head-wise/partial with explicit due allocation.</li>
            <li>All reports and audit rows are fetched with server-side pagination.</li>
            <li>Amounts entered in rupees are converted to paise before submission.</li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <FeeNewButton variant="primary" onClick={() => onNavigate("configuration", "categories")}>
              Open configuration
            </FeeNewButton>
            <FeeNewButton onClick={() => onNavigate("collection", "collect")}>
              Open collection counter
            </FeeNewButton>
          </div>
        </FeeNewCard>
      </div>
    </div>
  );
}
