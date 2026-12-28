import cron from "node-cron";
import mongoose from "mongoose";
import Diary from "../models/diary.js";
import { createNotificationHelper } from "../controllers/notificationController.js";

const TZ = "Asia/Kolkata";

export const startHomeworkReminderCron = () => {
  // Run every day at 8 AM IST
  cron.schedule(
    "0 8 * * *",
    async () => {
      try {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        // Find homework entries due today or tomorrow
        const entries = await Diary.find({
          type: "homework",
          dueDate: { $gte: today, $lte: tomorrow },
        }).lean();

        for (const entry of entries) {
          const dueDate = new Date(entry.dueDate);
          const isToday = dueDate.toDateString() === today.toDateString();
          const title = isToday
            ? "Homework Due Today 📚"
            : "Homework Due Tomorrow 📚";
          const message = `Homework is due ${isToday ? "today" : "tomorrow"}: ${entry.content?.slice(0, 100) || "Check your diary"}`;

          await createNotificationHelper({
            title,
            message,
            notificationType: "diary",
            eventType: "DIARY.HOMEWORK_ASSIGNED",
            createdBy: entry.teacherId,
            schoolId: entry.schoolId,
            targets: [
              {
                type: "class",
                classId: entry.classId,
                sectionId: entry.sectionId,
              },
            ],
            systemKey: `homework-reminder:${entry._id}:${today.toISOString().slice(0, 10)}`,
            link: "/student/diary",
          });
        }
        console.log(`[cron] Sent ${entries.length} homework reminder(s)`);
      } catch (err) {
        console.error("[cron] homework reminder error:", err);
      }
    },
    { timezone: TZ },
  );

  console.log("[cron] Homework reminder scheduler started (Asia/Kolkata) 8:00");
};
