import React from "react";
import { Image, View, Pressable, StyleSheet } from "react-native";
import {Text,LanguageSwitch} from "./Language";

export const colors = {
  paper: "#FFFFFF",
  ink: "#19211E",
  red: "#C92E22",
  green: "#16643D",
  muted: "#626B62",
  line: "#E4E6DF",
};
export const ui = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.paper },
  body: { padding: 20, paddingBottom: 44, gap: 14 },
  title: { fontSize: 26, fontWeight: "800", color: colors.ink },
  heading: { fontSize: 19, fontWeight: "700", color: colors.ink },
  text: { color: colors.ink, fontSize: 16, lineHeight: 23 },
  muted: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  card: {
    padding: 17,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: colors.line,
    gap: 10,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    paddingHorizontal: 13,
    backgroundColor: "white",
    color: colors.ink,
    fontSize: 16,
  },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  error: { color: "#9C271B", fontSize: 15 },
  button: {
    paddingVertical: 12,
    paddingHorizontal: 17,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
  },
});
export function Button({
  children,
  onPress,
  secondary = false,
  disabled = false,
  selected,
  accessibilityLabel,
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        ui.button,
        {
          borderWidth: selected === undefined ? 0 : 1,
          borderColor: selected ? colors.red : colors.line,
          backgroundColor:
            selected !== undefined
              ? selected
                ? "#FDECE6"
                : "white"
              : secondary
                ? "#FDECE6"
                : colors.red,
          opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
        },
      ]}
    >
      <Text
        style={{
          fontWeight: "700",
          color: selected !== undefined || secondary ? colors.ink : "white",
        }}
      >
        {children}
      </Text>
    </Pressable>
  );
}

export function Brand({ title, children }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <Image
        source={require("../assets/logo.png")}
        resizeMode="contain"
        style={{ width: 54, height: 45 }}
      />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ color: colors.red, fontSize: 10, fontWeight: "700" }}>
          HOT PIZZA ACE
        </Text>
        <Text style={{ fontSize: 17, fontWeight: "700", color: colors.ink }}>
          {title}
        </Text>
      </View>
      {children}
      <LanguageSwitch />
    </View>
  );
}
export function Tabs({ current, go }) {
  return (
    <View
      style={{
        flexDirection: "row",
        backgroundColor: "white",
        borderTopWidth: 1,
        borderColor: colors.line,
      }}
    >
      {["Home", "Menu", "Offers", "Orders", "Account"].map((tab) => (
        <Pressable
          key={tab}
          accessibilityRole="tab"
          accessibilityState={{ selected: current === tab }}
          onPress={() => go(tab)}
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            minHeight: 55,
          }}
        >
          <Text
            style={{
              fontSize: 12,
              fontWeight: "700",
              color: current === tab ? colors.red : colors.muted,
            }}
          >
            {tab}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
export function Choice({ title, detail, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        ui.card,
        pressed && { backgroundColor: "#FDECE6" },
      ]}
    >
      <Text style={[ui.text, { fontWeight: "700" }]}>{title} ›</Text>
      <Text style={ui.muted}>{detail}</Text>
    </Pressable>
  );
}
