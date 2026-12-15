import React, { useEffect, useState } from "react";
import { View, Image, Pressable, TextInput, Platform, AppState } from "react-native";
import {Text, useHindi} from "./Language";
import PushSettings, { Alerts, directFCM } from "./PushSettings";
import Constants from "expo-constants";
import * as Store from "expo-secure-store";
import { identity } from "./journey.mjs";
import { commerce, signIn, requestOtp, verifyOtp, appleLogin } from "./customer-api";
import { Button, ui } from "./ui";

export function LoginChoices({ run, busy, identify, clear, error, value, setValue,
  password, setPassword, emailOpen, setEmailOpen, staging, google }) {
  const hi = useHindi();
  const [code, enter] = useState("");
  const [address, sent] = useState(null);
  const [wait, count] = useState(0);
  const [focused, focus] = useState(false);
  const apple = process.env.EXPO_PUBLIC_APPLE_SIGN_IN === "true";
  useEffect(() => {
    if (wait > 0) {
      const timer = setTimeout(() => count(wait - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [wait]);
  const submit = () => run(async () => {
    if (address) return identify(await verifyOtp(address, code), true);
    const a = identity(emailOpen ? "email" : "auto", value);
    if (emailOpen) return identify(await signIn(a.email, password), true);
    if (!staging) {
      if (a.phone) throw Error("Phone login is unavailable. Use email or Google.");
      setEmailOpen(true);
      return;
    }
    await requestOtp(a);
    sent(a);
    enter("");
    count(60);
  });
  const label = emailOpen ? (hi ? "ईमेल" : "Email ID") :
    (hi ? "फ़ोन नंबर या ईमेल आईडी" : "Phone number or email ID");
  const blocked = busy || (address ? !/^\d{6,8}$/.test(code) :
    emailOpen ? !password || !value.trim() : staging && wait > 0);
  const line = {flex:1,height:1,backgroundColor:"#E4E6DF"};
  return (
    <View style={{gap:12}}>
      {address ? <>
        <Text style={ui.heading}>Enter your latest code</Text>
        <Text style={ui.muted}>{address.email || address.phone}</Text>
        <TextInput accessibilityLabel="Verification code" style={ui.input}
          autoComplete="one-time-code" value={code} editable={!busy}
          onChangeText={enter} maxLength={8} keyboardType="number-pad"/>
      </> : <>
        <TextInput accessibilityLabel={label} placeholder={label}
          placeholderTextColor="#69716F" autoCorrect={false} autoCapitalize="none"
          keyboardType="email-address" value={value} editable={!busy}
          onFocus={()=>focus(true)} onBlur={()=>focus(false)}
          style={[ui.input,{minHeight:52,borderRadius:14,borderColor:focused?"#C92E22":"#C9CECB"}]}
          onChangeText={v=>{clear();setValue(v)}} returnKeyType="done"
          onSubmitEditing={()=>{if(!blocked && !emailOpen) submit()}}/>
        {emailOpen && <TextInput style={ui.input} accessibilityLabel="Password"
          placeholder={hi?"पासवर्ड":"Password"} secureTextEntry autoFocus
          autoComplete="current-password" editable={!busy} value={password}
          onChangeText={setPassword} onSubmitEditing={()=>{if(!blocked)submit()}}/>}
      </>}
      {!!error && <Text accessibilityLiveRegion="polite" style={ui.error}>{error}</Text>}
      <Button disabled={blocked} onPress={submit}>
        {address ? "Verify & continue" : emailOpen ? "Sign in" : wait && staging ? "Send in "+wait+"s" : "Continue"}
      </Button>
      {address && <Button secondary disabled={busy || wait>0} onPress={()=>run(async()=>{
        await requestOtp(address); enter(""); count(60);
      })}>{wait ? "Resend in "+wait+"s" : "Resend code"}</Button>}
      {(staging || emailOpen) && <Pressable accessibilityRole="button" disabled={busy}
        style={{alignSelf:"center",justifyContent:"center",minHeight:40}}
        onPress={()=>{
          clear();sent(null);enter("");setPassword("");
          if (!emailOpen && !address && !value.includes("@")) setValue("");
          setEmailOpen(!emailOpen && !address);
        }}>
        <Text style={{fontSize:14,fontWeight:"600",color:"#A9271C"}}>
          {emailOpen || address ? "Other sign-in options" : "Use password"}
        </Text>
      </Pressable>}
      {!address && <>
        <View style={{flexDirection:"row",alignItems:"center",gap:14}}>
          <View style={line}/><Text style={[ui.muted,{fontSize:13}]}>or continue with</Text><View style={line}/>
        </View>
        <View style={{flexDirection:"row",justifyContent:"center",gap:18}}>
          {["Google","Apple"].map(provider=>{
            const isApple=provider==="Apple", disabled=busy || (isApple && !apple);
            return <Pressable key={provider} accessibilityRole="button"
              accessibilityLabel={(hi?"लॉगिन करें, ":"Continue with ")+provider}
              accessibilityState={{disabled}} disabled={disabled}
              onPress={isApple ? ()=>run(async()=>identify(await appleLogin(),true)) : google}
              style={({pressed})=>({width:56,height:52,borderRadius:16,borderWidth:1,
                borderColor:"#DBDFDC",backgroundColor:pressed?"#FDECE6":"white",
                alignItems:"center",justifyContent:"center"})}>
              <Image source={isApple?require("../assets/apple.png"):require("../assets/google.png")}
                style={{width:26,height:26,opacity:disabled?0.36:1}}/>
            </Pressable>
          })}
        </View>
      </>}
    </View>
  );
}
const device = (id) => "push." + id;
export async function disablePush(id) {
  const token = await Store.getItemAsync(device(id));
  if (token) await commerce(id, ["notifications"], { token, enabled: false });
  await Store.deleteItemAsync(device(id));
}
export function CoinExpiry({rule,light=false}) {
  if (!rule || !Number.isInteger(rule.expiryDays)) return null;
  const date = rule.expiresAt && new Date(rule.expiresAt);
  const valid = date && Number.isFinite(date.getTime());
  const when = valid ? new Date(date.getTime()+330*60000).toISOString().slice(0,16).replace("T"," ") : "";
  return <Text style={light?{color:"white"}:ui.text}>
    {rule.expiryDays ? "New coins expire after "+rule.expiryDays+" days." : "New coins have no expiry."}
    {when && rule.expiringCoins>0 ? " Next expiry · "+rule.expiringCoins+" coins on "+when+" IST." : ""}
  </Text>;
}
export function Member({ user, rule, busy, run }) {
  const projectId =
    Constants.easConfig?.projectId || process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  const [enabled, toggle] = useState(false);
  useEffect(() => {
    Store.getItemAsync(device(user.id))
      .then((t) => toggle(!!t))
      .catch(() => {});
  }, [user.id]);
  return (
    <>
      <View style={[ui.card, { backgroundColor: "#182D24", padding: 20 }]}>
        <Text style={{ color: "#FFDC61", fontWeight: "700" }}>ACE REWARDS</Text>
        <Text style={{ fontSize: 34, fontWeight: "800", color: "white" }}>
          {rule ? rule.balance + " coins" : "Balance unavailable"}
        </Text>
        {rule && (
          <Text style={{ color: "white" }}>
            1 coin per ₹{rule.earn} on completed orders. Redeem {rule.cost}{" "}
            coins for ₹{rule.amount} off at checkout.
          </Text>
        )}
        <CoinExpiry rule={rule} light />
      </View>
      <PushSettings busy={busy} />
      {directFCM ? <Alerts key={user.id} owner={user.id} busy={busy} /> : Platform.OS === "android" || (!projectId && !enabled) ? (
        <Text style={ui.muted}>
          Follow your order progress in My orders.
        </Text>
      ) : (
        <Button
          secondary
          disabled={busy}
          onPress={() =>
            run(async () => {
              if (enabled) {
                await disablePush(user.id);
                toggle(false);
                return;
              }
              const push = await import("expo-notifications");
              if (Platform.OS === "android")
                await push.setNotificationChannelAsync("orders", {
                  name: "Order updates",
                  importance: push.AndroidImportance.HIGH,
                });
              if (!(await push.requestPermissionsAsync()).granted)
                throw Error("Allow notifications in phone settings.");
              const { data: token } = await push.getExpoPushTokenAsync({
                projectId,
              });

              await commerce(user.id, ["notifications"], {
                token,
                enabled: true,
              });
              await Store.setItemAsync(device(user.id), token);
              toggle(true);
            })
          }
        >
          {enabled
            ? "Turn off order notifications"
            : "Enable order notifications"}
        </Button>
      )}
    </>
  );
}
export function Help({ order, user, busy, run }) {
  const [requests, set] = useState([]),
    [topic, select] = useState(""),
    [notes, write] = useState(""),
    [rating, rate] = useState(0),
    [open, expand] = useState(false);
  const [stale, setStale] = useState(false);
  const waiting = requests.some((r) => !r.response);
  useEffect(() => {
    if (!open || !waiting || busy) return;
    let active = true,
      running = false;
    async function refresh() {
      if (!active || running || AppState.currentState !== "active") return;
      running = true;
      try {
        const result = await commerce(user.id, [
          "orders",
          order.id,
          "requests",
        ]);
        if (active) {
          set(result.requests);
          setStale(false);
        }
      } catch {
        if (active) setStale(true);
      } finally {
        running = false;
      }
    }
    const timer = setInterval(refresh, 10000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      active = false;
      clearInterval(timer);
      sub.remove();
    };
  }, [open, waiting, busy, order.id, user.id]);
  const done = ["delivered", "picked_up"].includes(order.status);
  const path = ["orders", order.id, "requests"];
  return (
    <>
      <Button
        secondary
        disabled={busy}
        onPress={() =>
          run(async () => {
            if (!open) {
              set((await commerce(user.id, path)).requests);
              setStale(false);
            }
            expand(!open);
          })
        }
      >
        {open
          ? "Close support"
          : done
            ? "Rate order or get help"
            : "Get help or view requests"}
      </Button>
      {open && (
        <View style={ui.card}>
          {stale && (
            <Text style={ui.error}>Unable to refresh replies. Retrying…</Text>
          )}
          {requests.map((r) => (
            <View key={r.id}>
              <Text style={ui.heading}>
                {r.topic} · {r.id.slice(0, 8)}
              </Text>
              <Text style={ui.text}>
                {r.rating ? r.rating + " / 5 " : ""}
                {r.notes}
              </Text>
              <Text style={ui.muted}>
                {r.response || "Request received · awaiting review"}
              </Text>
            </View>
          ))}
          {[
            ...(done ? ["Feedback"] : []),
            "Missing item",
            "Payment or refund",
            ...(!done && order.status !== "cancelled" ? ["Cancellation"] : []),
            "Other",
          ]
            .filter((t) => !requests.some((r) => r.topic === t))
            .map((t) => (
              <Button
                key={t}
                disabled={busy}
                secondary={topic !== t}
                onPress={() => {
                  select(t);
                  write("");
                  rate(0);
                }}
              >
                {t}
              </Button>
            ))}
          {!!topic && (
            <>
              {topic === "Feedback" ? (
                <View style={ui.row}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Text
                      key={n}
                      accessibilityRole="button"
                      accessibilityLabel={n + " stars"}
                      onPress={() => rate(n)}
                      style={{ color: "#C92E22", fontSize: 30, padding: 4 }}
                    >
                      {rating >= n ? "★" : "☆"}
                    </Text>
                  ))}
                </View>
              ) : (
                <Text style={ui.muted}>
                  The restaurant will review your request. No automatic
                  cancellation or refund.
                </Text>
              )}
              <TextInput
                style={ui.input}
                placeholder={
                  topic === "Feedback"
                    ? "Feedback (optional)"
                    : "Describe the issue"
                }
                accessibilityLabel="Message"
                multiline
                maxLength={600}
                value={notes}
                onChangeText={write}
              />
              <Button
                disabled={
                  busy || (topic === "Feedback" ? !rating : !notes.trim())
                }
                onPress={() =>
                  run(async () => {
                    const result = await commerce(user.id, path, {
                      topic,
                      rating,
                      notes,
                    });
                    set(result.requests);
                    select("");
                    write("");
                  })
                }
              >
                {topic === "Feedback" ? "Send feedback" : "Send request"}
              </Button>
            </>
          )}
        </View>
      )}
    </>
  );
}
