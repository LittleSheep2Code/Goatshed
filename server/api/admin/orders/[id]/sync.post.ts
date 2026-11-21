import { eq } from "drizzle-orm";
import { requireAdmin } from "~~/server/utils/admin";
import { db } from "~~/server/utils/db";
import { orders } from "~~/server/db/index";
import { syncOrderFromStargate } from "~~/server/utils/snOrder";

export default defineEventHandler(async (event) => {
  await requireAdmin(event);

  const orderId = getRouterParam(event, "id");
  if (!orderId) throw createError({ statusCode: 400, statusMessage: "Missing order ID" });

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!order) throw createError({ statusCode: 404, statusMessage: "Order not found" });

  await syncOrderFromStargate(event, order);

  return { id: order.id, status: order.status, deliveryStatus: order.deliveryStatus, paidAt: order.paidAt };
});
