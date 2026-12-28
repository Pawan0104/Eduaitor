import { useEffect, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { FaArrowLeft, FaCertificate } from "react-icons/fa";

const API = import.meta.env.VITE_API_URL;

const fmtDate = (d) =>
  d
    ? new Date(d).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

export default function ParentCertificates() {
  const navigate = useNavigate();
  const isMobile = window.innerWidth <= 768;
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await axios.get(`${API}/certificates/my`, {
          withCredentials: true,
        });
        setRows(data?.data || []);
      } catch {
        setRows([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="min-h-screen p-4 sm:p-8 text-[rgb(var(--text))]">
      {isMobile && (
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[rgb(var(--surface))] shadow-sm border border-slate-100 text-sm font-bold mb-4"
        >
          <FaArrowLeft size={14} /> Back
        </button>
      )}
      <div className="max-w-2xl mx-auto">
        <h1 className="text-xl font-bold">Certificates</h1>
        <p className="text-sm text-[rgb(var(--text-muted))] mt-1 mb-5">
          Certificates issued to your child by the school.
        </p>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-[rgb(var(--surface))] p-8 text-center text-sm text-slate-500">
            Loading…
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-[rgb(var(--surface))] p-8 text-center text-sm text-slate-500">
            No certificates have been issued yet.
          </div>
        ) : (
          <div className="space-y-3">
            {rows.map((row) => (
              <div
                key={row._id}
                className="rounded-2xl border border-slate-200 bg-[rgb(var(--surface))] p-4 flex items-start gap-3"
              >
                <span className="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <FaCertificate />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-sm">
                    {row.label || row.certificateType || "Certificate"}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {row.certificateNo ? `No: ${row.certificateNo} · ` : ""}
                    Issued: {fmtDate(row.issueDate)}
                  </p>
                  {(row.conduct || row.remarks) && (
                    <p className="text-xs text-slate-600 mt-1">
                      {[row.conduct, row.remarks].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
