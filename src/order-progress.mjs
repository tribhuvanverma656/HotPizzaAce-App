export const statusNames = {
  pending: "Awaiting confirmation",
  confirmed: "Order confirmed",
  preparing: "In the oven",
  ready: "Ready to go",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  picked_up: "Picked up",
  cancelled: "Cancelled",
  rejected: "Rejected",
};

export function orderProgress(fulfillment, status) {
  const stages = ["pending", "confirmed", "preparing", "ready"];
  if (fulfillment === "delivery") stages.push("out_for_delivery", "delivered");
  else if (fulfillment === "pickup") stages.push("picked_up");
  else return [];

  const current = stages.indexOf(status);
  if (current === -1) return [];
  return stages.map((id, index) => ({
    id,
    label: statusNames[id],
    state: index === current ? "current" : index < current ? "done" : "upcoming",
  }));
}
