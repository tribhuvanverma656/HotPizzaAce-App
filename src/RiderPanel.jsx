import PushSettings, { Alerts } from "./PushSettings";
import AccountPrivacy from "./AccountPrivacy";
import React from "react";
import { View, Pressable, StyleSheet } from "react-native";
import { Text } from "./Language";
import { ui, colors, Button } from "./ui";

export function RiderTabs({ tab, go }) {
  return (
    <View style={styles.nav}>
      {["Trips", "History", "Account"].map((name) => (
        <Pressable
          key={name}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === name }}
          onPress={() => go(name)}
          style={[styles.tab, tab === name && styles.selected]}
        >
          <Text
            style={{
              fontWeight: "700",
              color: tab === name ? colors.red : colors.muted,
            }}
          >
            {name}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
export function Summary({ activity, orders }) {
  const ready = orders.filter((o) => o.status === "ready").length;
  return (
    <View style={styles.hero}>
      <Text style={styles.label}>BARRA / TODAY</Text>
      <View style={styles.row}>
        {[
          [activity?.today, "Delivered"],
          [ready, "To pick up"],
          [orders.length - ready, "On the way"],
        ].map(([count, label]) => (
          <View key={label} style={{ flex: 1 }}>
            <Text style={styles.num}>{count ?? "—"}</Text>
            <Text style={styles.caption}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
export function History({ activity }) {
  if (!activity)
    return (
      <Text style={ui.muted}>
        Delivery history is unavailable. Refresh to try again.
      </Text>
    );
  return (
    <>
      {activity.earnings && (
        <View style={ui.card}>
          <Text style={ui.heading}>Incentives earned · IST</Text>
          {["today", "week", "month"].map((period, i) => (
            <View style={styles.row} key={period}>
              <Text style={ui.text}>
                {["Today", "This week", "This month"][i]}
              </Text>
              <Text style={ui.heading}>₹{activity.earnings[period]}</Text>
            </View>
          ))}
        </View>
      )}
      <View style={ui.card}>
        {[
          [activity.today, "Today"],
          [activity.week, "This week · Mon–Sun"],
          [activity.month, "This month"],
          [activity.total, "All time"],
        ].map(([n, label]) => (
          <View key={label} style={styles.row}>
            <Text style={ui.text}>{label}</Text>
            <Text style={ui.heading}>{n}</Text>
          </View>
        ))}
      </View>
      <Text style={ui.heading}>Recent deliveries</Text>
      <Text style={ui.muted}>Last 30 completed trips · India time</Text>
      {!activity.recent.length && (
        <Text style={ui.text}>
          Your first completed delivery will appear here.
        </Text>
      )}
      {activity.recent.map((item, i) => (
        <View style={styles.entry} key={item.number + i}>
          <Text style={{ ...ui.text, fontWeight: "700" }}>{item.number}</Text>
          <Text style={ui.muted}>{item.time} IST</Text>
          <Text style={{ color: colors.green, fontWeight: "700" }}>
            ✓ Delivered
          </Text>
        </View>
      ))}
    </>
  );
}
export function Account({ profile, signOut, busy, session, owner }) {
  return (
    <>
      <View style={ui.card}>
        <Text style={ui.heading}>{profile.name}</Text>
        <Text style={{ color: colors.green, fontWeight: "700" }}>
          Approved delivery partner
        </Text>
        <Text style={ui.text}>Hot Pizza Ace · Barra, Kanpur</Text>
        <Text style={ui.muted}>{profile.orders.length} active assignments</Text>
      </View>
      <PushSettings rider busy={busy} />
      <Alerts owner={owner} session={session} busy={busy} />
      <View style={ui.card}>
        <Text style={ui.heading}>Trip help</Text>
        <Text style={ui.text}>
          Confirm pickup at the restaurant. Check sharing status in Trips.
          Precise location is required for pickup. Tracking starts automatically
          and continues on Android while using Maps. It stops on delivery.
        </Text>
        <Text style={ui.text}>
          At the destination, ask the customer for the code on their tracking
          screen. Contact the restaurant if the code is unavailable.
        </Text>
      </View>
      <AccountPrivacy />
      <Button secondary disabled={busy} onPress={signOut}>
        Log out
      </Button>
    </>
  );
}
const styles = StyleSheet.create({
  hero: { backgroundColor: "#173D30", borderRadius: 20, padding: 18, gap: 14 },
  label: {
    color: "#BEE3CA",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  num: {
    fontSize: 32,
    fontWeight: "800",
    color: "white",
    fontVariant: ["tabular-nums"],
  },
  caption: { fontSize: 13, color: "#F4FFF6" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  entry: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: colors.line,
    gap: 4,
  },
  nav: { flexDirection: "row", borderTopWidth: 1, borderColor: colors.line },
  tab: {
    flex: 1,
    paddingVertical: 18,
    alignItems: "center",
    borderTopWidth: 3,
    borderColor: "transparent",
  },
  selected: { borderColor: colors.red, backgroundColor: "#FFF6F2" },
});
