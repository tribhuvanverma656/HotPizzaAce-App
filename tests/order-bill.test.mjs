import test from "node:test";
import assert from "node:assert/strict";
import {billLines, paymentLabel, canCancel, printableBill} from "../src/order-bill.mjs";
import {getCartTotals} from "../src/pricing.mjs";

const order = {
  number:"QA-015", createdAt:"2026-12-01T10:00:00Z", invoice:{number:"TEST-001",kind:"test_bill"}, version:1,
  paymentMode:"razorpay_test", paymentMethod:"upi", paymentStatus:"initiated", status:"pending", fulfillment:"delivery",
  branchName:"Barra", customer:{name:"Test <buyer>"}, items:[{name:"Pizza & corn",quantity:1,unitPrice:10500,options:["Regular"]}],
  subtotal:10500, discount:500, deliveryFee:0, total:10000,
  tax:{total:500,includedTotal:500,cgst:250,sgst:250},
};
test("bill uses stored order amounts, separates included tax, and escapes printed text", () => {
  const lines=Object.fromEntries(billLines(order));
  assert.equal(lines["GST added"],0);
  assert.equal(lines["GST already included in MRP"],500);
  assert.equal(lines["Order total"],10000);
  const html=printableBill(order);
  for (const s of ["Pizza &amp; corn","Test &lt;buyer&gt;","TEST-001","Test order bill"]) assert.ok(html.includes(s));
  assert.equal(paymentLabel({...order,paymentStatus:"paid"}),"Captured · test payment");
  assert.equal(paymentLabel({...order,refundSyncPending:true}),"Refund under review");
});
test("customer cancellation follows eligibility and requires the displayed order revision", () => {
  assert.equal(canCancel(order),true);
  for(const patch of [{status:"confirmed"},{paymentMethod:"cash"},{paymentStatus:"paid"},{channel:"counter"},{version:undefined},{refund:{amount:100}},{paymentReviewRequired:true},{refundSyncPending:true}])
    assert.equal(canCancel({...order,...patch}),false);
});
test("checkout applies the current Barra coupon minimum and cap before rounding", () => {
  const p={id:"p",price:10000,sizes:[],crusts:[],toppings:[],available:true};
  const item={id:"line",productId:"p",toppingIds:[],quantity:2,notes:""};
  const settings={couponCode:"PIZZA",couponPercent:20,couponMinimum:15000,couponMaximum:2500,deliveryFee:2000,freeDeliveryThreshold:20000};
  const quote=(qty,code) => getCartTotals([{...item,quantity:qty}],[p],settings,code,"delivery");
  assert.equal(quote(2,"pizza").discount,2500);
  assert.equal(quote(2,"pizza").total,17500);
  assert.equal(quote(1,"PIZZA").discount,0);
  assert.equal(quote(2,"OTHER").discount,0);
});
