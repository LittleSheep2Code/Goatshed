import { eq, and } from "drizzle-orm";
import { db } from "~~/server/utils/db";
import { orders } from "~~/server/db/index";
import { syncOrderFromStargate } from "~~/server/utils/snOrder";

export default defineEventHandler(async (event) => {
  const session = event.context.session;
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: "Not authenticated" });
  }

  const orderId = getRouterParam(event, "id");
  if (!orderId) {
    throw createError({ statusCode: 400, statusMessage: "Missing order ID" });
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, session.user.id)))
    .limit(1);

  if (!order) {
    throw createError({ statusCode: 404, statusMessage: "Order not found" });
  }

  await syncOrderFromStargate(event, order);

  return {
    id: order.id,
    orderId: order.orderId,
    amount: order.amount,
    currency: order.currency,
    quantity: order.quantity,
    remarks: order.remarks,
    status: order.status,
    deliveryStatus: order.deliveryStatus,
    paidAt: order.paidAt,
    createdAt: order.createdAt,
    productType: order.productType,
  };
});
