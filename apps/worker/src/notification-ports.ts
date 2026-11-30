import type { NotificationDelivery } from "./notification-domain.js";
export type DailySlot = "allowed" | "capped" | "quiet";
export interface NotificationQueue {
  enqueueDue(now: string): Promise<number>;
  claim(
    workerId: string,
    batchSize: number,
    leaseSeconds: number,
  ): Promise<NotificationDelivery[]>;
  canSend(delivery: NotificationDelivery): Promise<boolean>;
  /** One promotional push per member per day, shared with the new-post digest. Transactional notices are always allowed. */
  takeDailySlot(delivery: NotificationDelivery): Promise<DailySlot>;
  releaseDailySlot(delivery: NotificationDelivery): Promise<void>;
  complete(delivery: NotificationDelivery): Promise<void>;
  retry(
    delivery: NotificationDelivery,
    error: { code: string; retryable: boolean; disableSubscription: boolean },
  ): Promise<void>;
}
export interface PushSender {
  send(delivery: NotificationDelivery): Promise<void>;
}
