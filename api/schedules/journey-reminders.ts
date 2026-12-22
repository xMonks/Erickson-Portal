import { handleSchedule } from "@vercel/schedules";
import { readFileSync } from "fs";
import path from "path";
import { initializeApp, getApps } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { runJourneyReminderSweep } from "../../src/shared/journeyReminderCore";

function getFirestoreDb() {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  const firebaseConfig = JSON.parse(readFileSync(configPath, "utf-8"));
  const existing = getApps().find((a) => a.name === "firebase-schedule-app");
  const fbApp = existing || initializeApp(firebaseConfig, "firebase-schedule-app");
  return getFirestore(fbApp, firebaseConfig.firestoreDatabaseId);
}

export const POST = handleSchedule(async (metadata) => {
  console.log(
    `[Vercel Schedule] Running ${metadata.name} (executionId=${metadata.executionId}, scheduledAt=${metadata.scheduledAt.toISOString()})`
  );

  const fbDb = getFirestoreDb();
  const result = await runJourneyReminderSweep(fbDb, {
    triggerType: "vercel-schedule",
    executionId: metadata.executionId,
  });

  console.log("[Vercel Schedule] Result:", JSON.stringify(result));

  if (result.errors && result.errors.length > 0 && result.sentCount === 0) {
    throw new Error(result.errors.join("; "));
  }
});
