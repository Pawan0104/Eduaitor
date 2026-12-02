import React, { lazy, useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import { RefreshCw } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useAcademicSession } from "../context/AcademicSessionContext";
import { readStoredSession } from "../lib/academicSession";
import { feeNewApi, feeNewList } from "../lib/feeNewApi";
import { SUBMODULE_BY_ID } from "../constants/submodules";
import { FeeNewButton, FeeNewShell, FeeNewState } from "../components/FeeNewUI";
const FeeNewOverview = lazy(() => import("../components/FeeNewOverview"));
const FeeNewConfiguration = lazy(() => import("../components/FeeNewConfiguration"));
import {
  COLLECTION_SCREENS,
  CONFIG_SCREENS,
  STUDENT_FEE_SCREENS,
} from "../components/FeeNewConstants";
const FeeNewStudentFees = lazy(() => import("../components/FeeNewStudentFees"));
const FeeNewCollection = lazy(() => import("../components/FeeNewCollection"));
const FeeNewReports = lazy(() => import("../components/FeeNewReports"));
const FeeNewAudit = lazy(() => import("../components/FeeNewAudit"));

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "configuration", label: "Configuration" },
  { key: "student-fees", label: "Student Fees" },
  { key: "collection", label: "Collection" },
  { key: "reports", label: "Reports" },
  { key: "audit", label: "Audit Trail" },
];

const SUB_TABS = {
  configuration: CONFIG_SCREENS,
  "student-fees": STUDENT_FEE_SCREENS,
  collection: COLLECTION_SCREENS,
};

const EMPTY_META = {
  categories: [],
  groups: [],
  studentGroups: [],
  studentGroupTypes: [],
  studentGroupSettings: {},
  heads: [],
  structures: [],
  plans: [],
  discountRules: [],
  students: [],
  classes: [],
  paymentModes: [],
};

function normaliseMeta(body) {
  const data = body?.data ?? body ?? {};
  const pick = (key) => feeNewList(data[key] ?? body?.[key], []);
  return {
    categories: pick("categories"),
    groups: pick("groups"),
    studentGroups: pick("studentGroups"),
    studentGroupTypes: pick("studentGroupTypes"),
    studentGroupSettings:
      data.studentGroupSettings ?? body?.studentGroupSettings ?? {},
    heads: pick("heads"),
    structures: pick("structures"),
    plans: pick("plans"),
    discountRules: pick("discountRules"),
    students: pick("students"),
    classes: pick("classes"),
    paymentModes: pick("paymentModes"),
  };
}

export default function FeeManagementNew() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const focus =
    location.pathname.includes("fee-management-new") ||
    location.pathname.includes("/fee-management");
  const { user } = useAuth();
  const sessionContext = useAcademicSession();
  const [meta, setMeta] = useState(EMPTY_META);
  const [metaLoading, setMetaLoading] = useState(true);

  const activeTab = TABS.some((tab) => tab.key === searchParams.get("tab"))
    ? searchParams.get("tab")
    : "overview";
  const subTabs = SUB_TABS[activeTab] || [];
  const activeScreen = subTabs.some((item) => item.key === searchParams.get("screen"))
    ? searchParams.get("screen")
    : subTabs[0]?.key || "";

  const loadMeta = useCallback(async (notify = false) => {
    setMetaLoading(true);
    try {
      const body = await feeNewApi.getMeta();
      setMeta(normaliseMeta(body));
    } catch (error) {
      if (notify) toast.error(error.message);
      setMeta(EMPTY_META);
    } finally {
      setMetaLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  const session =
    sessionContext?.selectedName ||
    sessionContext?.activeName ||
    readStoredSession() ||
    "";

  const permissions = useMemo(() => {
    const explicit = Array.isArray(user?.submodulePermissions)
      ? user.submodulePermissions
      : [];
    return explicit
      .filter((id) => String(id).startsWith("finance."))
      .map((id) => SUBMODULE_BY_ID[id]?.label || id);
  }, [user]);

  const changeTab = (tab) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    const screens = SUB_TABS[tab] || [];
    if (screens.length) next.set("screen", screens[0].key);
    else next.delete("screen");
    setSearchParams(next);
  };

  const changeScreen = (screen) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", activeTab);
    next.set("screen", screen);
    setSearchParams(next);
  };

  const screenLabel = subTabs.find((item) => item.key === activeScreen)?.label;
  const tabLabel = TABS.find((tab) => tab.key === activeTab)?.label || "Overview";
  const title = screenLabel ? `${tabLabel} · ${screenLabel}` : tabLabel;
  const description =
    activeTab === "overview"
      ? "A clean workspace for fee configuration, assignment, dues, collection, reporting and audit."
      : "Changes are saved directly through the fee-new API. All money fields are stored in paise.";

  const renderScreen = () => {
    if (metaLoading) {
      return <FeeNewState loading empty={false} />;
    }
    switch (activeTab) {
      case "configuration":
        return (
          <FeeNewConfiguration
            screen={activeScreen}
            meta={meta}
            session={session}
            refreshMeta={() => loadMeta(false)}
          />
        );
      case "student-fees":
        return <FeeNewStudentFees screen={activeScreen} meta={meta} session={session} />;
      case "collection":
        return (
          <FeeNewCollection
            screen={activeScreen}
            meta={meta}
            session={session}
            onCollected={() => loadMeta(false)}
          />
        );
      case "reports":
        return <FeeNewReports meta={meta} />;
      case "audit":
        return <FeeNewAudit />;
      case "overview":
      default:
        return (
          <FeeNewOverview
            meta={meta}
            session={session}
            onNavigate={(tab, screen) => {
              const next = new URLSearchParams();
              next.set("tab", tab);
              if (screen) next.set("screen", screen);
              setSearchParams(next);
            }}
          />
        );
    }
  };

  return (
    <FeeNewShell
      active={activeTab}
      tabs={TABS}
      onTab={changeTab}
      subTabs={subTabs}
      subActive={activeScreen}
      onSubTab={changeScreen}
      title={title}
      description={description}
      session={session === "all" ? sessionContext?.activeName || "" : session}
      permissions={permissions}
      focus={focus}
      actions={
        <FeeNewButton size="sm" onClick={() => loadMeta(true)}>
          <RefreshCw size={13} /> Refresh master data
        </FeeNewButton>
      }
    >
      <React.Suspense fallback={<FeeNewState loading empty={false} />}>
        {renderScreen()}
      </React.Suspense>
    </FeeNewShell>
  );
}
