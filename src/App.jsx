import {VoiceHost} from "./TripContact";
import {Language} from "./Language";
import React from "react";
import { KeyboardAvoidingView, StatusBar } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as Store from "expo-secure-store";
import { Alert, ActivityIndicator } from "react-native";
import { persistPartner, riderKey } from "./rider-session.mjs";
import Rider from "./Rider";
import Customer from "./Customer";
import { ui } from "./ui";

export default function App() {
  const [role, setRole] = React.useState(undefined);
  const switching = React.useRef(false);
  async function restore() {
    try {
      setRole(await Store.getItemAsync(riderKey));
    } catch {
      Alert.alert(
        "Could not restore your session",
        "Unlock your device and retry.",
        [{ text: "Retry", onPress: restore }],
      );
    }
  }
  React.useEffect(() => {
    void restore();
  }, []);
  async function enterPartner() {
    if (switching.current) return;
    switching.current = true;
    try {
      await persistPartner(Store, "login");
      setRole("login");
    } catch {
      Alert.alert("Could not open rider mode", "Please try again.");
    } finally {
      switching.current = false;
    }
  }
  return (
    <SafeAreaProvider>
      <SafeAreaView style={ui.page}>
        <StatusBar barStyle="dark-content" />
        <Language><KeyboardAvoidingView style={ui.page} behavior="height">
          {role === undefined ? (
            <ActivityIndicator />
          ) : role === null ? (
            <><Customer enterPartner={enterPartner} /><VoiceHost /></>
          ) : (
            <Rider initial={role} onExit={() => setRole(null)} />
          )}
        </KeyboardAvoidingView></Language>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
