import { useNavigate } from "react-router-dom";

const STEPS = [
  { key: "subjects", title: "Subjects Master", subtitle: "Full-page subject catalog", badge: "book" },
  { key: "streams", title: "Stream Master", subtitle: "Create, edit & deactivate streams", badge: "S" },
  { key: "classes", title: "Class & Sections", subtitle: "Structure, strength & streams", badge: "1" },
  { key: "compulsory", title: "Compulsory Subjects", subtitle: "Class & Stream fixed", badge: "2" },
  { key: "optional", title: "Optional Groups", subtitle: "Common & Stream electives", badge: "3" },
  { key: "teachers", title: "Teachers Assignment", subtitle: "Class & Subject Teachers", badge: "4" },
  { key: "flow", title: "Flow Simulator", subtitle: "Test Class → Stream → Sec", badge: "eye" },
];

const STEP_ROUTES = {
  subjects: "/school/subjects-master",
  streams: "/school/streams",
  classes: "/school/classes-subjects",
  compulsory: "/school/compulsory-subjects",
  optional: "/school/optional-groups",
  teachers: "/school/teachers-assignment",
  flow: "/school/flow-simulator",
};

function StepIcon({ stepKey }) {
  if (stepKey === "classes") {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 opacity-85" aria-hidden="true">
        <path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"></path>
        <path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"></path>
        <path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"></path>
      </svg>
    );
  }
  if (stepKey === "streams") {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 opacity-85" aria-hidden="true">
        <path d="M4 6h16"></path>
        <path d="M7 12h10"></path>
        <path d="M10 18h4"></path>
      </svg>
    );
  }
  if (stepKey === "compulsory") {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 opacity-85" aria-hidden="true">
        <rect width="18" height="11" x="3" y="11" rx="2" ry="2"></rect>
        <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
      </svg>
    );
  }
  if (stepKey === "optional") {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 opacity-85" aria-hidden="true">
        <path d="M13 5h8"></path>
        <path d="M13 12h8"></path>
        <path d="M13 19h8"></path>
        <path d="m3 17 2 2 4-4"></path>
        <path d="m3 7 2 2 4-4"></path>
      </svg>
    );
  }
  if (stepKey === "teachers") {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 opacity-85" aria-hidden="true">
        <path d="m16 11 2 2 4-4"></path>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
        <circle cx="9" cy="7" r="4"></circle>
      </svg>
    );
  }
  return null;
}

export default function AcademicSetupNav({ active }) {
  const navigate = useNavigate();

  return (
    <nav aria-label="Academic Setup Steps" className="bg-white border border-slate-200 rounded-xl p-2 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-7 gap-2">
      {STEPS.map((tab) => {
        const isActive = active === tab.key;
        const activeCls = isActive
          ? "bg-[#4834b8] border-[#4834b8] text-white"
          : "bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100";
        const badgeCls = isActive
          ? "bg-white text-[#4834b8]"
          : tab.badge === "S"
            ? "bg-indigo-50 text-[#4834b8] border border-indigo-200"
            : "bg-white border border-slate-300 text-slate-600";

        return (
          <button
            key={tab.key}
            type="button"
            aria-current={isActive ? "step" : undefined}
            onClick={() => {
              if (!isActive && STEP_ROUTES[tab.key]) navigate(STEP_ROUTES[tab.key]);
            }}
            className={`px-3 py-2.5 rounded-lg border text-left transition flex items-start gap-2.5 cursor-pointer ${activeCls}`}
          >
            <span className={`w-6 h-6 rounded-md text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5 ${badgeCls}`}>
              {tab.badge === "book" && (
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 7v14"></path>
                  <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"></path>
                </svg>
              )}
              {tab.badge === "eye" && (
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"></path>
                  <circle cx="12" cy="12" r="3"></circle>
                </svg>
              )}
              {!["book", "eye"].includes(tab.badge) && tab.badge}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <StepIcon stepKey={tab.key} />
                <span className="text-xs font-bold truncate">{tab.title}</span>
              </div>
              <div className={`text-[10.5px] truncate mt-0.5 ${isActive ? "text-indigo-100" : "text-slate-500"}`}>
                {tab.subtitle}
              </div>
            </div>
          </button>
        );
      })}
    </nav>
  );
}
