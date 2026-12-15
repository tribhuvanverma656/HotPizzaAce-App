import { money } from "./ordering.mjs";

export function canCancel(order) {
  return (!order.channel || order.channel === "website") && order.status === "pending" &&
    order.paymentMethod !== "cash" && ["initiated","pending","failed"].includes(order.paymentStatus) &&
    !order.paymentReviewRequired && !order.refundSyncPending && !order.refund && Number.isInteger(order.version);
}

export function paymentLabel(order) {
  if (order.testVoid) return "Voided test";
  if (order.refundSyncPending) return "Refund under review";
  if (order.refund?.status === "full") return "Refunded";
  if (order.refund?.status === "partial") return "Partially refunded";
  if (order.paymentReviewRequired) return "Payment under review";
  if (order.paymentStatus === "paid") return order.paymentMode?.endsWith("_test") ? "Captured · test payment" : "Captured";
  return {initiated:"Awaiting payment", pending:"Pending", failed:"Failed", simulated_paid:"Simulated payment"}[order.paymentStatus] || order.paymentStatus;
}

export function billLines(order) {
  const rows = [["Items subtotal", order.subtotal], ["Delivery fee", order.deliveryFee]];
  if (order.discount) rows.push(["Discount " + (order.coupon || ""), -order.discount]);
  if (order.tax) {
    if (order.tax.includedTotal) rows.push(["GST already included in MRP", order.tax.includedTotal]);
    rows.push(["GST added", order.tax.total - (order.tax.includedTotal || 0)]);
  }
  if (order.roundOff) rows.push(["Round off", order.roundOff]);
  rows.push(["Order total", order.total]);
  if (order.refund?.amount) rows.push(["Refund processed", order.refund.amount]);
  return rows;
}

function escape(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
}
export function printableBill(order) {
  const supplier = order.tax?.supplier;
  const date = new Date(order.invoice?.issuedAt || order.createdAt).toLocaleString("en-IN", {timeZone:"Asia/Kolkata"});
  const test = order.environment === "development" || order.invoice?.kind === "test_bill" ||
    order.paymentMode === "simulation" || order.paymentMode?.endsWith("_test") || !!order.testVoid;
  const heading = test ? "Test order bill" : order.invoice?.kind === "tax_invoice" ? "Tax invoice" : "Provisional order bill";
  const row = (label, amount) => "<tr><td>" + escape(label) + "</td><td>" + escape(money(amount)) + "</td></tr>";
  const info = [supplier?.address || order.branchAddress, supplier?.gstin && "GSTIN " + supplier.gstin,
    supplier?.fssaiNumber && "FSSAI " + supplier.fssaiNumber, order.invoice?.number, order.number, date + " IST",
    order.customer?.name, order.fulfillment === "delivery" ? "Delivery" : "Pickup", paymentLabel(order)].filter(Boolean);
  const items = order.items.map(i => row([i.quantity + " × " + i.name,...(i.options || [])].join(" · "), i.quantity * i.unitPrice));
  const tax = order.tax ? [row("Total CGST",order.tax.cgst),row("Total SGST",order.tax.sgst)] : [];
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:15px sans-serif;color:#292821;margin:24px auto;max-width:640px}h1{font-size:22px}td{padding:6px 0;border-bottom:1px solid #ddd}td:last-child{text-align:right}table{width:100%;border-collapse:collapse}p{line-height:1.5}</style></head><body><h1>' +
    escape(supplier?.businessName || "Hot Pizza Ace") + '</h1><h2>' + heading + '</h2><p>' + info.map(escape).join("<br>") +
    '</p><table>' + items.join("") + billLines(order).map(([label,amount])=>row(label,amount)).join("") +
    '</table>' + (tax.length ? '<h3>GST breakdown</h3><table>'+tax.join("")+'</table>' : "") +
    (test ? "<p>Staging test document. No real payment.</p>" : "") + "</body></html>";
}
