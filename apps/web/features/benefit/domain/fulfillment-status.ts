import { z } from "zod";

export const fulfillmentMethodSchema = z.enum([
  "digital",
  "physical_shipping",
  "on_site_pickup",
]);
export const fulfillmentStatusSchema = z.enum([
  "information_required",
  "ready",
  "shipping_preparing",
  "shipping_in_transit",
  "shipping_completed",
  "pickup_available",
  "pickup_completed",
  "digital_delivered",
]);
export type FulfillmentMethod = z.infer<typeof fulfillmentMethodSchema>;
export type FulfillmentStatus = z.infer<typeof fulfillmentStatusSchema>;
