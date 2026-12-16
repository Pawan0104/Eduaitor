import { useNavigate } from "react-router-dom";
import { FaArrowLeft } from "react-icons/fa";
import { useAuth } from "../context/AuthContext";
import SchoolDataImport from "../components/SchoolDataImport";

/**
 * School Admin bulk upload: teachers, staff, students, subjects and classes.
 * Reuses the same importer the Super Admin uses after creating a school;
 * the backend allows a School Admin to import only for their own school.
 */
const BulkUpload = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const schoolId = user?.school_id || user?.schoolId;
  const school = {
    _id: schoolId,
    school_name: user?.school_name || "School",
  };

  return (
    <div className="min-h-screen p-4 sm:p-8">
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white shadow-sm border border-slate-100 text-sm font-bold text-slate-600 active:scale-95 transition-transform mb-4"
      >
        <FaArrowLeft size={14} />
        Back
      </button>

      {schoolId ? (
        <SchoolDataImport
          school={school}
          onClose={() => navigate(-1)}
          onDone={() => navigate(-1)}
        />
      ) : (
        <p className="text-sm text-red-500">School not identified.</p>
      )}
    </div>
  );
};

export default BulkUpload;
