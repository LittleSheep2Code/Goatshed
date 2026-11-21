import type { H3Event } from "h3";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { orders } from "~~/server/db/index";
import { snFetch } from "./sn-api";

/**
 * Maps Stargate wallet `OrderStatus` values (integer enum in LightHouse:
 * 0=Unpaid, 1=Paid, 2=Cancelled, 3=Finished, 4=Expired, or string names)
 * to Goatshed's localized order status strings.
 */
const SN_STATUS_MAP: Record<string, string> = {
  unpaid: "待支付",
  paid: "已支付",
  cancelled: "已取消",
  finished: "已完成",
  expired: "已取消",
  "0": "待支付",
  "1": "已支付",
  "2": "已取消",
  "3": "已完成",
  "4": "已取消",
};

export function toLocalOrderStatus(snStatus: string | number | null | undefined): string | null {
  if (snStatus === null || snStatus === undefined || snStatus === "") return null;
  const key = String(snStatus).toLowerCase();
  return SN_STATUS_MAP[key] ?? String(snStatus);
}

/**
 * Fetches the upstream Stargate order (`/stargate/orders/{id}`) and syncs
 * local status/delivery fields on `order` when upstream has changed.
 */
export async function syncOrderFromStargate<
  T extends { id: string; orderId: string; status: string; deliveryStatus: string | null; paidAt: Date | null },
>(event: H3Event, order: T): Promise<T> {
  const snOrder = await snFetch<Record<string, unknown>>(
    event,
    `/stargate/orders/${encodeURIComponent(order.orderId)}`,
  );

  const localStatus = toLocalOrderStatus(snOrder.status as string | number | null | undefined);
  if (!localStatus) return order;

  if (localStatus === "已支付" && order.status !== "已支付") {
    const paidAt = new Date();
    await db
      .update(orders)
      .set({ status: "已支付", paidAt, deliveryStatus: "pending" })
      .where(eq(orders.id, order.id));
    order.status = "已支付";
    order.paidAt = paidAt;
    order.deliveryStatus = "pending";
  } else if (localStatus !== order.status) {
    await db
      .update(orders)
      .set({ status: localStatus })
      .where(eq(orders.id, order.id));
    order.status = localStatus;
  }

  return order;
}
