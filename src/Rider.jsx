import { VoiceHost } from "./TripContact";
import { Collection, RiderCash } from "./RiderCash";
import FirebaseTest, { stopAlerts } from "./PushSettings";
import { policy } from "./release-policy.mjs";
import { RiderApplication } from "./RiderApplication";
import React, { useRef, useEffect, useState } from "react";
import {
  AppState,
  Alert,
  BackHandler,
  Platform,
  Linking,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { Text } from "./Language";
import { RiderTrip } from "./Delivery";
import { googleSession } from "./customer-api";
import { directionsUrl, pickupLocation } from "./ordering.mjs";
import { riderRequest, riderProfile, logoutRider } from "./rider-api";
import * as Store from "expo-secure-store";
import { persistPartner } from "./rider-session.mjs";
import { RiderTabs, Summary, History, Account } from "./RiderPanel";
import { Button, Brand, ui } from "./ui";

export default function Rider({ initial, onExit }) {
  const [tab, setTab] = useState("Trips");
  const [activity, setActivity] = useState(null);
  const [restoring, setRestoring] = useState(initial !== "login");
  const scroll = useRef(null);
  function go(next) {
    setTab(next);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (tab !== "Trips") go("Trips");
      else scroll.current?.scrollTo({ y: 0, animated: true });
      return true;
    });
    return () => back.remove();
  }, [tab]);
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState("");
  const [profile, setProfile] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [registration, setRegistration] = useState(false);
  const refreshAuth = useRef(
    initial === "login" ? null : { refresh: initial, expires: 0 },
  );
  const [receipt, setReceipt] = useState("");
  const owner = useRef(null);
  const session = useRef(null),
    alive = useRef(true),
    working = useRef(false);
  useEffect(() => {
    alive.current = true;
    if (refreshAuth.current) void load(false);
    return () => {
      alive.current = false;
    };
  }, []);
  async function exit() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      await stopAlerts(owner.current, "rider", session.current);
      await persistPartner(Store, null);
      const token = session.current;
      session.current = null;
      refreshAuth.current = null;
      if (token) void logoutRider(token);
      onExit();
    } catch {
      setError("Could not clear this session. Please try logging out again.");
      working.current = false;
      setBusy(false);
    }
  }
  function signOut() {
    Alert.alert(
      "Log out of rider mode?",
      "Trip location sharing will stop. You will return to customer ordering.",
      [
        { text: "Stay", style: "cancel" },
        { text: "Log out", style: "destructive", onPress: exit },
      ],
    );
  }
  async function load(signIn) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    let token = session.current;
    try {
      if (signIn) {
        const result =
          signIn === "google"
            ? await googleSession()
            : await riderRequest("/auth/v1/token?grant_type=password", null, {
                email: email.includes("@")
                  ? email.trim()
                  : email.trim().toLowerCase() + "@riders.hotpizzaace.invalid",
                password,
              });
        refreshAuth.current = {
          refresh: result.refresh_token,
          expires: Date.now() + result.expires_in * 1000,
        };
        owner.current = result.user?.id;
        token = result.access_token;
        if (!token) throw new Error("Unable to verify this sign-in.");
      }
      if (!signIn && refreshAuth.current?.expires < Date.now() + 60000) {
        const updated = await riderRequest(
          "/auth/v1/token?grant_type=refresh_token",
          null,
          { refresh_token: refreshAuth.current.refresh },
        );
        owner.current = updated.user?.id;
        token = updated.access_token;
        refreshAuth.current = {
          refresh: updated.refresh_token,
          expires: Date.now() + updated.expires_in * 1000,
        };
      }
      if (!token || !refreshAuth.current?.refresh)
        throw new Error("Sign in again to continue.");
      if (session.current !== token) {
        await persistPartner(Store, refreshAuth.current.refresh);
        session.current = token;
      }
      const dashboard = await riderProfile(token);
      if (dashboard && dashboard.finance) {
        dashboard.finance.routePay = await riderRequest("/rest/v1/rpc/hpa_route_pay",token,{}).catch(() => null);
      }
      if (alive.current) {
        session.current = token;
        setProfile(dashboard);
        setRegistration(dashboard === null);
        setPassword("");
        setRestoring(false);
        if (dashboard) {
          const info = await riderRequest(
            "/rest/v1/rpc/hpa_rider_activity",
            token,
            {},
          ).catch(() => null);
          const earnings = await riderRequest(
            "/rest/v1/rpc/hpa_rider_earnings",
            token,
            {},
          ).catch(() => null);
          if (alive.current) setActivity(info ? { ...info, earnings } : null);
        } else setActivity(null);
      }
    } catch (e) {
      if (e.transient && refreshAuth.current) {
        if (!profile && !registration) {
          setRestoring(true);
          setPassword("");
        }
        if (alive.current)
          setError("Could not refresh. Check your connection and retry.");
        return;
      }
      if (token) void logoutRider(token);
      await persistPartner(Store, "login").catch(() => {});
      refreshAuth.current = null;
      session.current = null;
      if (alive.current) {
        setProfile(null);
        setActivity(null);
        setReceipt("");
        setTab("Trips");
        setRestoring(false);
        setRegistration(false);
        setPassword("");
        setError(e.message);
      }
    } finally {
      working.current = false;
      if (alive.current) setBusy(false);
    }
  }
  useEffect(() => {
    if (!profile && !registration && !restoring) return;
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void load(false);
    }, 30000);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void load(false);
    });
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, [profile, registration, restoring]);
  async function availability(next) {
    if (working.current || !session.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    try {
      const online = await riderRequest(
        "/rest/v1/rpc/hpa_set_availability",
        session.current,
        { p_online: next },
      );
      if (online !== next) throw Error();
      if (alive.current) setActivity((prev) => ({ ...prev, online }));
    } catch {
      if (alive.current) {
        setActivity((prev) => (prev ? { ...prev, online: null } : null));
        setError("Availability unconfirmed. Refresh to check.");
      }
    } finally {
      working.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function navigate(address) {
    try {
      await Linking.openURL(directionsUrl(address, Platform.OS));
    } catch {
      setError("Unable to open directions on this device.");
    }
  }
  return (
    <>
      <ScrollView
        ref={scroll}
        contentContainerStyle={ui.body}
        keyboardShouldPersistTaps="handled"
      >
        <Brand title="Delivery partner" />
        <Text style={ui.title}>
          {profile
            ? tab === "Trips"
              ? "My deliveries"
              : tab === "History"
                ? "Delivery history"
                : "My account"
            : restoring
              ? "Restoring rider session"
              : registration
                ? "Partner registration"
                : "Delivery partner login"}
        </Text>
        {error !== "" && (
          <Text accessibilityLiveRegion="polite" style={ui.error}>
            {error}
          </Text>
        )}
        {restoring ? (
          <>
            <Button disabled={busy} onPress={() => load(false)}>
              {busy ? "Checking session…" : "Retry"}
            </Button>
            <Button secondary disabled={busy} onPress={signOut}>
              Log out
            </Button>
          </>
        ) : profile ? (
          <>
            {tab === "Account" && (
              <Account
                session={session.current}
                owner={owner.current}
                profile={profile}
                signOut={signOut}
                busy={busy}
              />
            )}
            {tab === "History" && (
              <>
                <RiderCash finance={profile.finance} history />
                <History activity={activity} />
              </>
            )}
            <View
              style={{ display: tab === "Trips" ? "flex" : "none", gap: 14 }}
            >
              <Text style={ui.muted}>{profile.name} · Barra, Kanpur</Text>
              {typeof activity?.online === "boolean" && (
                <View style={[ui.row, { justifyContent: "space-between" }]}>
                  <Text style={ui.heading}>
                    {activity.online ? "Online" : "Offline"}
                  </Text>
                  <Button
                    secondary={activity.online}
                    disabled={busy}
                    onPress={() => availability(!activity.online)}
                  >
                    {activity.online ? "Go offline" : "Go online"}
                  </Button>
                </View>
              )}
              {activity?.online === false && (
                <Text style={ui.muted}>
                  No new assignments. Finish any current trips.
                </Text>
              )}
              <Summary activity={activity} orders={profile.orders} />
              {profile.orders.length === 0 ? (
                <RiderCash finance={profile.finance} />
              ) : (
                <Text style={ui.muted}>
                  See earnings and deposits in History.
                </Text>
              )}
              {!activity && !busy && (
                <Text style={ui.muted}>
                  Completed count unavailable. Refresh to try again.
                </Text>
              )}
              {!!receipt && (
                <Text accessibilityLiveRegion="polite" style={ui.text}>
                  {receipt}
                </Text>
              )}
              {!profile.orders.length && (
                <Text style={ui.text}>No active deliveries assigned.</Text>
              )}
              {profile.orders.map((o) => (
                <View key={o.id} style={ui.card}>
                  <Text style={ui.heading}>{o.number}</Text>
                  <Text style={ui.text}>
                    {o.status === "ready"
                      ? "Ready for pickup"
                      : "Out for delivery"}
                  </Text>
                  <Collection order={o} />
                  {o.status === "ready" && (
                    <>
                      <Text style={ui.muted}>Pickup · Barra</Text>
                      <Text selectable style={ui.text}>
                        {o.pickup}
                      </Text>
                    </>
                  )}
                  <Text style={ui.muted}>Deliver to</Text>
                  <Text selectable style={ui.text}>
                    {o.destination}
                  </Text>
                  {o.status === "ready" ? (
                    <Button
                      secondary
                      disabled={!o.pickup}
                      onPress={() => navigate(pickupLocation(o.pickup))}
                    >
                      Pickup directions
                    </Button>
                  ) : (
                    <Button
                      disabled={!o.destination}
                      onPress={() => navigate(o.destination)}
                    >
                      Delivery directions
                    </Button>
                  )}
                  <Button
                    secondary
                    onPress={() =>
                      Alert.alert(
                        "Delivery help",
                        o.number +
                          " · For delays, address issues or payment questions, contact Barra. Stop safely before using the phone.",
                        [
                          { text: "Close", style: "cancel" },
                          ...(/^\+?[0-9]{8,15}$/.test(process.env.EXPO_PUBLIC_RESTAURANT_PHONE || "") ? [{
                            text: "Call restaurant",
                            onPress: () =>
                              Linking.openURL("tel:" + process.env.EXPO_PUBLIC_RESTAURANT_PHONE).catch(() =>
                                setError("Call " + process.env.EXPO_PUBLIC_RESTAURANT_PHONE),
                              ),
                          }] : []),
                        ],
                      )
                    }
                  >
                    Delivery help
                  </Button>
                  {o.handoff && (
                    <RiderTrip
                      order={o}
                      token={session.current}
                      refresh={async (result) => {
                        setProfile((prev) =>
                          prev
                            ? {
                                ...prev,
                                orders:
                                  result === "delivered"
                                    ? prev.orders.filter(
                                        (item) => item.id !== o.id,
                                      )
                                    : prev.orders.map((item) =>
                                        item.id === o.id
                                          ? { ...item, status: result }
                                          : item,
                                      ),
                              }
                            : prev,
                        );
                        setReceipt(
                          o.number +
                            (result === "delivered"
                              ? " · Delivered"
                              : " · Picked up for delivery"),
                        );
                        await load(false);
                      }}
                    />
                  )}
                </View>
              ))}
            </View>
            {tab !== "Account" && (
              <Button secondary disabled={busy} onPress={() => load(false)}>
                {busy
                  ? "Refreshing…"
                  : tab === "History"
                    ? "Refresh history"
                    : "Refresh assignments"}
              </Button>
            )}
          </>
        ) : registration && !policy.staging ? (
          <Text style={ui.muted}>
            Please contact the Barra restaurant to set up your rider account.
          </Text>
        ) : registration ? (
          <RiderApplication
            token={session.current}
            refresh={() => load(false)}
            busy={busy}
          />
        ) : (
          <>
            <Text style={ui.muted}>
              {policy.staging
                ? "Sign in to register with Barra or see your assignments."
                : "Sign in with your approved Barra rider account."}
            </Text>
            <Button secondary disabled={busy} onPress={() => load("google")}>
              Continue with Google
            </Button>
            <TextInput
              accessibilityLabel="Username or email"
              style={ui.input}
              placeholder="Username or email"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              value={email}
              onChangeText={setEmail}
            />
            <TextInput
              accessibilityLabel="Password"
              style={ui.input}
              placeholder="Rider password"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
            <Button
              disabled={busy || !email.trim() || !password}
              onPress={() => load(true)}
            >
              {busy ? "Checking account…" : "Partner login"}
            </Button>
            <FirebaseTest rider busy={busy} />
          </>
        )}
        {!profile && !restoring && (
          <Button
            secondary
            disabled={busy}
            onPress={registration ? signOut : exit}
          >
            {registration ? "Log out" : "Switch to customer app"}
          </Button>
        )}
      </ScrollView>
      {!!profile && <VoiceHost token={session.current} />}
      {!!profile && <RiderTabs tab={tab} go={go} />}
    </>
  );
}
