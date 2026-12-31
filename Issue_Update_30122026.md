# Issue Update - 30/12/2026

## Status Summary

1. Save Assignment button bottom placement - FIXED (TeachersAssignment.jsx bottom Save button, verified)
2. Save Common Subject button bottom placement - FIXED (AcademicSetupNav beforeNavigate + CompulsorySubjects auto-save on Next)
3. Diary: remove "content is required" for classwork/homework/remarks - FIXED (DiaryTeacher gentle optional warning; attachment-only allowed)
4. Teacher diary view like parent view - FIXED (DiaryTeacher sections visible with text OR attachment)
5. Teacher diary edit (pencil) - FIXED (one editor for classwork/homework/remarks; up to 3 attachments per entry)
6. Diary date selection for past days - FIXED
7. Single notification for diary update - FIXED
8. Diary attachment single & linked to section - FIXED (per-type Diary documents; up to 3 files persisted; PDFs stored as raw)
9. Pay Fees row mismatch (00 vs due) - FIXED (ParentFee.jsx merges legacy + fee-pro + new-fee sources; renders correct summary)
10. Groups section details - FIXED (Group.jsx tabbed detail: Overview, Documents, Events, Members, Messages, Subjects, Syllabus; group-scoped endpoints)
11. Group message open link from notification - FIXED (messageNotifier link /parent/group?open=; NotificationPage/Topbar Open Group button)
12. Remove "Pages Taught" menu, move Syllabus to groups - FIXED (Sidebar/TeacherMenu cleaned; Syllabus embedded in Group tabs + Groups|Syllabus switcher)
13. Create Assignment chapter filter by subject - FIXED (backend schoolId/ObjectId guards + scoping; import cross-grade guard; UI subject filter)
14. Short answer grading option for teacher - FIXED (PATCH /api/assignment/.../grade; StudentDetailView toggle + marks; pending/graded badges)
15. Class Test error "Error loading class subject teacher data" - FIXED (loadDropdowns skips /teachers for teachers; Promise.allSettled)
16. Create Exam Paper AI Generate "class name, subject name required" - FIXED (emptyPaper fields + handleAI name resolution + backend Class/Subject fallback)
17. Syllabus PDF view error - FIXED (streamPdfFromUrl proxy; /syllabus/pdf/view + /syllabus/chapters/:id/pdf-view; group-scoped pdf-view; https-only hosts; 60MB cap)

## Notes
- Main repo pushed (commit 823a286); deploy repo synced (c59510d).
- Production backend needs git pull + restart (Render eduaitor-api.onrender.com and/or cPanel) for backend changes to go live.
- #13 root cause: Eduaitor International School Grade 2 Mathematics had 163 mixed chapters from multi-grade catalog imports on 2026-12-28; data not deleted; cleanup/re-import guidance provided to user.
- Never repeat the Studybase password.