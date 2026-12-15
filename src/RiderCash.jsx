import React from "react";
import { Linking, View } from "react-native";
import { Text } from "./Language";
import { ui } from "./ui";

export const money = (n) => "₹" + n.toLocaleString("en-IN");
export function Collection({ order }) {
  if (!Number.isSafeInteger(order.due))
    return (
      <Text style={ui.error}>
        Payment unconfirmed. Contact the restaurant before collecting.
      </Text>
    );
  const cash = order.due > 0;
  return (
    <View
      style={{
        backgroundColor: cash ? "#fff1df" : "#e5f6ec",
        borderRadius: 14,
        padding: 14,
        gap: 4,
      }}
    >
      <Text style={[ui.heading, { color: cash ? "#8c3507" : "#105b37" }]}>
        {cash ? "COD · Unpaid" : "Paid"} · Collect {money(order.due)}
      </Text>
      <Text style={ui.text}>
        Order total {money(order.total)} · Restaurant due {money(order.due)}
      </Text>
      <Text style={ui.muted}>
        {cash
          ? "Deposit the full amount. Incentives are separate."
          : "Do not collect any payment."}
      </Text>
    </View>
  );
}
export function RiderCash({ finance: f, history = false }) {
  if (!f) return null;
  const plan = f.routePay;
  const pay = plan?.riders?.[0];
  const rs = n => money(n/100);
  return (
    <View style={ui.card}>
      {pay ? <>
        <Text style={ui.heading}>My payout · {rs(pay.due + f.owed*100)} due</Text>
        <Text style={ui.text}>Total earned {rs(pay.earned+f.earned*100)} · Paid {rs(pay.paid+f.paidOut*100)}</Text>
        <Text style={ui.text}>Distance pay {rs(pay.earned)} · Paid {rs(pay.paid)} · Due {rs(pay.due)}</Text>
        <Text style={ui.muted}>{plan.rate ? rs(plan.rate)+"/km · Minimum "+rs(plan.minimum)+" per new delivery" : "Distance pay off for new orders"}</Text>
        {!!pay.pending && <Text style={ui.muted}>{pay.pending} routes pending, excluded from totals</Text>}
        <Text style={ui.muted}>Routing by <Text onPress={()=>Linking.openURL("https://www.geoapify.com/")}>Geoapify</Text> · <Text onPress={()=>Linking.openURL("https://www.openstreetmap.org/copyright")}>© OpenStreetMap contributors</Text></Text>
        {history && pay.entries.map(e=><View key={e.id} style={{paddingVertical:6}}>
          <Text style={ui.text}>{e.number} · {e.amount == null ? "Route pending" : rs(e.amount) + (e.paid ? " paid" : " due")}</Text>
          {e.meters != null && <Text style={ui.muted}>{e.meters/1000} km · {rs(e.rate)}/km · Min {rs(e.minimum)}</Text>}
          {e.meters != null && e.amount === e.minimum && Math.round(e.meters * e.rate / 1000) < e.minimum && (
            <Text style={ui.muted}>Minimum payout applied</Text>
          )}
          {e.paid && <Text style={ui.muted}>Recorded {new Date(e.paid).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</Text>}
        </View>)}
      </> : <Text style={ui.muted}>Distance payout unavailable. Refresh to retry.</Text>}
      <Text style={ui.heading}>Cash to deposit · {money(f.pending)}</Text>
      <Text style={ui.text}>
        Collected today {money(f.today)} · Deposited today{" "}
        {money(f.depositedToday)}
      </Text>
      <Text style={ui.muted}>
        All dates · Collected {money(f.collected)} · Deposited{" "}
        {money(f.deposited)}
      </Text>
      <Text style={ui.text}>
        Delivery incentives earned · {money(f.earned)}
      </Text>
      <Text style={ui.muted}>
        {f.target
          ? money(f.bonus) +
            " every " +
            f.target +
            " deliveries · " +
            f.progress +
            " toward next bonus"
          : "Incentives off"}{" "}
        
      </Text>
      <Text style={ui.text}>
        Bonus paid {money(f.paidOut)} · Bonus due {money(f.owed)}
      </Text>
      {history && (
        <>
          <Text style={ui.heading}>Recent settlements · IST</Text>
          {!f.entries.length && <Text style={ui.muted}>No entries yet</Text>}
          {f.entries.map((e) => (
            <View key={e.id} style={{ paddingVertical: 6 }}>
              <Text style={ui.text}>
                {e.number} ·{" "}
                {e.amount ? "COD " + money(e.amount) : "Paid · ₹0 collected"}
              </Text>
              <Text style={ui.muted}>
                {e.at}
                {e.amount ? " · " + (e.deposit || "Deposit pending") : ""}
              </Text>
              <Text style={ui.text}>
                Bonus earned {money(e.reward)}
                {e.reward > 0
                  ? " · Bonus · " + (e.payout || "Payout pending")
                  : " · No bonus"}
              </Text>
            </View>
          ))}
        </>
      )}
    </View>
  );
}
