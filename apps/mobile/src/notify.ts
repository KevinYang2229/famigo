/** D-15：用手機本機通知排提醒（不經推播伺服器）。每次待辦變動就全部重排。 */
import * as Notifications from "expo-notifications";
import type { Task } from "@famigo/core/src/review";
import { planReminders } from "./reminders";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** 第一次有待辦時才詢問通知權限；拒絕也不影響其他功能。 */
export async function ensurePermission(): Promise<boolean> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  if (!cur.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

let queue = Promise.resolve();
let generation = 0;
export function rescheduleReminders(tasks: Task[]) {
  const ticket = ++generation;
  queue = queue
    .catch(() => undefined)
    .then(async () => {
      if (ticket !== generation) return;
      await Notifications.cancelAllScheduledNotificationsAsync();
      if (!tasks.length || !(await ensurePermission())) return;
      for (const r of planReminders(tasks)) {
        if (ticket !== generation) return;
        await Notifications.scheduleNotificationAsync({
          identifier: r.id,
          content: { title: r.title, body: r.body },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at },
        });
      }
    });
  return queue;
}
