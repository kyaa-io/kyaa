import { NotificationDeliveryError } from "./notification-domain.js";
import type { NotificationDelivery } from "./notification-domain.js";
import type { NotificationQueue, PushSender } from "./notification-ports.js";
export class NotificationWorker {
  constructor(
    private readonly queue: NotificationQueue,
    private readonly sender: PushSender,
    private readonly options: {
      workerId: string;
      batchSize: number;
      leaseSeconds: number;
      /** On together with the new-post digest (WEB_PUSH_DIGEST_MODE), so the two queues share one daily slot. */
      sharedDailyCap?: boolean;
    },
  ) {}
  async runOnce() {
    await this.queue.enqueueDue(new Date().toISOString());
    const deliveries = await this.queue.claim(
      this.options.workerId,
      this.options.batchSize,
      this.options.leaseSeconds,
    );
    for (const delivery of deliveries) {
      if (Date.parse(delivery.leaseExpiresAt) <= Date.now()) continue;
      try {
        if (!await this.queue.canSend(delivery))
          throw new NotificationDeliveryError("NOTIFICATION_NOT_SENDABLE", false);
        if (Date.parse(delivery.leaseExpiresAt) <= Date.now()) continue;
        await this.send(delivery);
        await this.queue.complete(delivery);
      } catch (error) {
        const failure =
          error instanceof NotificationDeliveryError
            ? error
            : new NotificationDeliveryError("UNEXPECTED_PUSH_ERROR", true);
        await this.queue.retry(delivery, {
          code: failure.code,
          retryable: failure.retryable,
          disableSubscription: failure.disableSubscription,
        });
      }
    }
    return deliveries.length;
  }
  private async send(delivery: NotificationDelivery) {
    if (!this.options.sharedDailyCap) return this.sender.send(delivery);
    const slot = await this.queue.takeDailySlot(delivery);
    // Dropped, not postponed: a day-before LIVE reminder sent the next morning would be wrong. The in-app notice stays.
    if (slot !== "allowed")
      throw new NotificationDeliveryError(slot === "quiet" ? "WEB_PUSH_QUIET_HOURS" : "WEB_PUSH_DAILY_CAP", false);
    try {
      await this.sender.send(delivery);
    } catch (error) {
      // A failed release must not hide why the send failed; the day then stays used, which only means fewer pushes.
      await this.queue.releaseDailySlot(delivery).catch(() => undefined);
      throw error;
    }
  }
}
