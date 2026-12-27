import React from "react";
import axios from "axios";
import { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";
import { FaArrowLeft } from "react-icons/fa";

const API = import.meta.env.VITE_API_URL;
const TYPE_STYLES = {
  homework: { badge: "bg-amber-50 text-amber-700", border: "border-l-amber-400" },
  classwork: { badge: "bg-blue-50 text-blue-700", border: "border-l-blue-400" },
  remark: { badge: "bg-violet-50 text-violet-700", border: "border-l-violet-400" },
};

function DiaryParent() {
  const [entries, setEntries] = useState([]);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [viewMonth, setViewMonth] = useState(new Date().getMonth());
  const [viewYear, setViewYear] = useState(new Date().getFullYear());
  const { user } = useAuth();
  const studentId = user?.student_id;

  const navigate = useNavigate();
  const isMobile = window.innerWidth <= 768;

  useEffect(() => {
    axios
      .get(`${API}/diary/parent/${studentId}`, { withCredentials: true })
      .then((response) => setEntries(response.data))
      .catch((error) => console.error("Error fetching parent diary:", error));
  }, []);

  const grouped = entries.reduce((acc, entry) => {
    const key = new Date(entry.date).toDateString();
    if (!acc[key]) acc[key] = {};
    const type = entry.type || "remark";
    if (!acc[key][type]) acc[key][type] = { ...entry, content: entry.content, _ids: [entry._id] };
    else {
      acc[key][type].content = acc[key][type].content + "\n" + entry.content;
      acc[key][type]._ids.push(entry._id);
    }
    return acc;
  }, {});

  // Convert grouped object to array of merged entries per date
  const mergedByDate = {};
  Object.keys(grouped).forEach((key) => {
    mergedByDate[key] = Object.values(grouped[key]);
  });

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const monthName = new Date(viewYear, viewMonth).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  const prevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(viewYear - 1); }
    else setViewMonth(viewMonth - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(viewYear + 1); }
    else setViewMonth(viewMonth + 1);
  };

  const selectedKey = selectedDate.toDateString();
  const selectedEntries = mergedByDate[selectedKey] || [];

  const fmtDay = (d) =>
    new Date(d).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="min-h-screen bg-[rgb(var(--bg))]">
      {isMobile && (
        <div className="px-4 pt-4">
          <button onClick={() => navigate(-1)} className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white shadow-sm border border-slate-100 text-sm font-bold text-[rgb(var(--text))] active:scale-95 transition-transform mb-2.5">
            <FaArrowLeft size={16} /> Back
          </button>
        </div>
      )}

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        <div className="bg-[rgb(var(--surface))] rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center justify-between mb-3">
            <button onClick={prevMonth} className="px-2 py-1 rounded-lg hover:bg-slate-100">‹</button>
            <h2 className="text-sm font-semibold">{monthName}</h2>
            <button onClick={nextMonth} className="px-2 py-1 rounded-lg hover:bg-slate-100">›</button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d => (
              <div key={d} className="font-semibold text-slate-500 py-1">{d}</div>
            ))}
            {Array.from({ length: firstDay }).map((_, i) => <div key={"e"+i} />)}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const day = i + 1;
              const date = new Date(viewYear, viewMonth, day);
              const key = date.toDateString();
              const hasEntry = !!mergedByDate[key];
              const isSelected = selectedDate.toDateString() === key;
              const isToday = new Date().toDateString() === key;
              return (
                <button
                  key={day}
                  onClick={() => setSelectedDate(date)}
                  className={`py-1.5 rounded-lg text-xs font-medium transition ${
                    isSelected ? "bg-blue-600 text-white"
                      : isToday ? "bg-blue-100 text-blue-700"
                      : hasEntry ? "bg-amber-100 text-amber-700"
                      : "hover:bg-slate-100"
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-[rgb(var(--surface))] rounded-2xl border border-slate-200 p-4">
          <h3 className="text-sm font-semibold mb-3">{fmtDay(selectedDate)}</h3>
          {selectedEntries.length === 0 ? (
            <p className="text-xs text-slate-500">No diary entries for this day.</p>
          ) : (
            <div className="space-y-3">
              {["classwork", "homework", "remark"].map((type) => {
                const items = selectedEntries.filter((e) => e.type === type);
                if (!items.length) return null;
                return items.map((entry, idx) => (
                  <div key={type + idx} className={`rounded-xl border-l-4 p-3 ${TYPE_STYLES[entry.type]?.border || "border-l-slate-300"} bg-slate-50`}>
                    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${TYPE_STYLES[entry.type]?.badge || ""}`}>
                      {entry.type}
                    </span>
                    <p className="text-sm mt-2 whitespace-pre-wrap">{entry.content}</p>
                    {entry.type === "homework" && entry.dueDate && (
                      <p className="text-xs text-amber-600 mt-1">
                        Due: {new Date(entry.dueDate).toLocaleDateString("en-IN")}
                      </p>
                    )}
                    {entry.attachments?.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {entry.attachments.map((att, ai) => (
                          <a key={ai} href={att.url} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 underline">
                            {att.name || "Attachment"}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ));
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default DiaryParent;