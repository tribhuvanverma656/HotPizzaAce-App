import React from "react";
import { Alert, Linking,  View } from "react-native";
import {Text} from "./Language";
import { Button, ui } from "./ui";
import { policy, stagingStore } from "./release-policy.mjs";

const contact = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || "support@example.com";
const store = policy.production ? "https://hotpizzaace.com" : stagingStore;
const guidance = "Send your request from your registered email where possible. For a rider account, include your rider username. The restaurant may ask you to verify ownership. Some order records may be retained for disputes or legal obligations. Never include passwords, codes or documents.";

export default function AccountPrivacy() {
  function open(url) {
    Linking.openURL(url).catch(() =>
      Alert.alert("Unable to open this link", "For account or data deletion, email " + contact + ".")
    );
  }
  return (
    <View style={ui.card}>
      <Text style={ui.heading}>Account and privacy</Text>
      <Button secondary onPress={() => open(store + "/privacy-policy")}>Privacy policy</Button>
      <Button secondary onPress={() => Alert.alert(
        "Request account deletion",
        guidance + "\n\nEmail " + contact + ". Opening a draft does not send the request.",
        [
          {text: "Cancel", style: "cancel"},
          {text: "Open email", onPress: () => open("mailto:" + contact + "?subject=" +
            encodeURIComponent("Hot Pizza Ace account and data deletion request") +
            "&body=" + encodeURIComponent("Please delete my Hot Pizza Ace account and associated personal data. Please confirm receipt and explain any records you must retain."))},
        ]
      )}>Request account deletion</Button>
    </View>
  );
}
