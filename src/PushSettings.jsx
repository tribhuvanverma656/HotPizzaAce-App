import React, { useState } from "react";
import {  View, Clipboard, Platform, NativeModules } from "react-native";
import {Text} from "./Language";
import * as push from "expo-notifications";
import { policy } from "./release-policy.mjs";
import { Button, ui } from "./ui";

const diagnostic = policy.staging && Platform.OS === "android" &&
  process.env.EXPO_PUBLIC_FCM_DIAGNOSTIC === "true";
push.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
  }),
});

export default function FirebaseTest({ rider = false, busy }) {
  const [pending,setPending] = useState(false);
  const [message,setMessage] = useState("");
  if (!diagnostic) return null;
  async function copyToken() {
    if (pending) return;
    setPending(true);
    setMessage("");
    try {
      await push.setNotificationChannelAsync(rider ? "assignments" : "orders", {
        name: rider ? "Delivery assignments" : "Order updates",
        importance: push.AndroidImportance.HIGH, sound: "default",
      });
      if (!(await push.requestPermissionsAsync()).granted) {
        setMessage("Allow notifications in phone settings and retry.");
        return;
      }
      const native = await push.getDevicePushTokenAsync();
      if (native.type !== "android" || !native.data) throw Error();
      Clipboard.setString(native.data);
      setMessage("Test token copied. Use only in Firebase Console.");
    } catch {
      setMessage("Firebase registration failed. Check Play services and network.");
    } finally {
      setPending(false);
    }
  }
  return <View style={ui.card}>
    <Text style={ui.heading}>{rider ? "Rider" : "Customer"} · Staging push test</Text>
    <Button secondary disabled={busy || pending} onPress={copyToken}>
      {pending ? "Connecting…" : "Copy Firebase test token"}
    </Button>
    {!!message && <Text style={ui.muted}>{message}</Text>}
  </View>;
}

import * as Store from "expo-secure-store";
import { restoreCustomer } from "./customer-api";
import { riderRequest } from "./rider-api";

export const directFCM = (policy.staging || policy.production) && Platform.OS === "android" &&
  process.env.EXPO_PUBLIC_DIRECT_FCM === "true";
const subscription = policy.production ? "push.android.production.v1" : "push.android.staging.v1";
const current = async () => JSON.parse((await Store.getItemAsync(subscription)) || "null");

async function bind(owner, role, token, session, enabled) {
  if (role === "customer") {
    const customer = await restoreCustomer();
    if (customer?.user.id !== owner) throw Error("Session changed");
    session = customer.token;
  }
  if (!session) throw Error("Sign in again");
  const saved = await riderRequest("/rest/v1/rpc/hpa_fcm_device",session,{
    p_token: token, p_role: role, p_enabled: enabled,
  });
  if (saved !== enabled) throw Error("Could not update notification settings");
}

export async function stopAlerts(owner, role, session) {
  if (!directFCM) return;
  const active = await current();
  if (!active || active.owner !== owner || active.role !== role) return;
  try {
    await bind(owner,role,active.token,session,false);
  } catch {
    // A stale session cannot detach the device remotely. Retire its local FCM registration.
    await push.unregisterForNotificationsAsync();
  }
  await Store.deleteItemAsync(subscription);
}

export function Alerts({ owner, session, busy }) {
  const role = session ? "rider" : "customer";
  const [active,setActive] = useState(false);
  const [working,setWorking] = useState(false);
  const [error,setError] = useState("");
  React.useEffect(()=>{
    if (!directFCM || !owner) return;
    let mounted=true;
    async function refresh(token) {
      const saved=await current();
      if (!mounted || saved?.owner!==owner || saved.role!==role) return;
      if (!(await push.getPermissionsAsync()).granted) return;
      const native=token || await push.getDevicePushTokenAsync();
      if (!mounted) return;
      if (saved.token!==native.data) {
        await bind(owner,role,native.data,session,true);
        await Store.setItemAsync(subscription,JSON.stringify({owner,role,token:native.data}));
        await bind(owner,role,saved.token,session,false);
      }
      if(mounted)setActive(true);
    }
    const failed=()=>{ if(mounted)setError("Could not refresh notifications. Try again."); };
    refresh().catch(failed);
    const listener=push.addPushTokenListener(token=>refresh(token).catch(failed));
    return ()=>{mounted=false;listener.remove();};
  },[owner,role,session]);
  if(!directFCM || !owner)return null;
  const rider = role==="rider";
  async function toggle() {
    if (working || busy) return;
    setWorking(true);
    setError("");
    try {
      if (active) {
        await stopAlerts(owner,role,session);
        setActive(false);
        return;
      }
      await push.setNotificationChannelAsync(rider?"assignments":"orders",{
        name:rider?"Delivery assignments":"Order updates", importance:push.AndroidImportance.HIGH,sound:"default",
      });
      if (!(await push.requestPermissionsAsync()).granted) {
        setError("Allow notifications in Android settings and retry.");
        return;
      }
      const {data:token}=await push.getDevicePushTokenAsync();
      await bind(owner,role,token,session,true);
      try { await Store.setItemAsync(subscription,JSON.stringify({owner,role,token})); }
      catch (e) { await bind(owner,role,token,session,false); throw e; }
      setActive(true);
    } catch { setError("Could not update alerts. Check your connection and try again."); }
    finally { setWorking(false); }
  }
  return <View style={ui.card}>
    <Text style={ui.heading}>{rider?"Delivery assignments":"Order updates"}</Text>
    <Text style={ui.muted}>{active?"Notifications on for this phone.":rider?"Get assignment and incoming call alerts.":"Get order updates and incoming call alerts."}</Text>
    {active && NativeModules.TripVoice?.ringSettings && <>
      <Text style={ui.muted}>Allow full-screen alerts for incoming delivery calls when your phone is locked. Your ringtone and Do Not Disturb settings apply.</Text>
      <Button secondary onPress={()=>NativeModules.TripVoice.ringSettings()}>Call notification settings</Button>
    </>}
    <Button secondary disabled={busy||working} onPress={toggle}>{working?"Updating…":active?"Turn off notifications":"Enable notifications"}</Button>
    {!!error && <Text style={ui.error}>{error}</Text>}
  </View>;
}
