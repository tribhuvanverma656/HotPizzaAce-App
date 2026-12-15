import { TripContact } from "./TripContact";
import { pickupArgs } from "./pickup.mjs";
import React, { useEffect, useRef, useState } from "react";
import {
  AppState,
  DeviceEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Keyboard,
  Linking,
  Platform,
  TextInput,
  View,
} from "react-native";
import { Text } from "./Language";
import RiderMap from "./RiderMap";
import * as Location from "expo-location";
import { restoreCustomer } from "./customer-api";
import { riderRequest } from "./rider-api";
import { Button, ui } from "./ui";

const rpc = (name, token, args = {}) =>
  riderRequest("/rest/v1/rpc/hpa_" + name, token, args);
async function accountRpc(userId, name, args) {
  const session = await restoreCustomer();
  if (!session || session.user.id !== userId)
    throw new Error("Please sign in again.");
  return rpc(name, session.token, args);
}
function useSnapshot(userId, name, orderId, revision) {
  const [state, setState] = useState({ data: null, error: "", loading: true });
  useEffect(() => {
    let active = true,
      pending = false;
    async function refresh() {
      if (pending || AppState.currentState !== "active") return;
      pending = true;
      try {
        const data = await accountRpc(
          userId,
          name,
          orderId ? { p_order: orderId } : {},
        );
        if (active) setState({ data, error: "" });
      } catch {
        if (active)
          setState({
            data: null,
            error: "Unable to refresh delivery details. Retrying…",
          });
      } finally {
        pending = false;
      }
    }
    refresh();
    const interval = setInterval(refresh, 15000);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") refresh();
    });
    return () => {
      active = false;
      clearInterval(interval);
      sub.remove();
    };
  }, [userId, name, orderId, revision]);
  return state;
}
function Fix({ fix, inline = false }) {
  const [error, setError] = useState("");
  if (
    !fix ||
    !Number.isFinite(fix.lat) ||
    !Number.isFinite(fix.lon) ||
    !Number.isFinite(Date.parse(fix.at)) ||
    Date.now() - Date.parse(fix.at) > 120000
  )
    return <Text style={ui.muted}>Waiting for a recent rider location.</Text>;
  const coords = fix.lat + "," + fix.lon;
  const url =
    Platform.OS === "ios"
      ? "https://maps.apple.com/?ll=" + coords
      : "https://www.google.com/maps/search/?api=1&query=" + coords;
  return (
    <View style={{ gap: 6 }}>
      {inline && <RiderMap fix={fix} />}
      <Text selectable style={ui.text}>
        Rider location · {fix.lat.toFixed(5)}, {fix.lon.toFixed(5)}
      </Text>
      <Text style={ui.muted}>
        Location updated {new Date(fix.at).toLocaleTimeString()}
      </Text>
      <Button
        secondary
        onPress={() =>
          Linking.openURL(url).catch(() => setError("Unable to open maps."))
        }
      >
        View rider on map
      </Button>
      {!!error && <Text style={ui.error}>{error}</Text>}
    </View>
  );
}
export function CustomerTrip({ order, userId }) {
  const { data, error } = useSnapshot(
    userId,
    "customer_trip",
    order.id,
    order.status,
  );
  return (
    <TripDetails userId={userId} data={data} error={error} order={order} />
  );
}
export function TripDetails({ data, error, order, userId }) {
  if (!data?.code) return error ? <Text style={ui.error}>{error}</Text> : null;
  return (
    <View style={ui.card}>
      <Text style={ui.heading}>Delivery code · {data.code}</Text>
      <Text style={ui.muted}>
        Give this code to your rider when you receive your order.
      </Text>
      {data.partner && (
        <Text style={ui.text}>Delivery partner · {data.partner}</Text>
      )}
      {order.status === "out_for_delivery" && (
        <>
          <TripContact
            order={order.id}
            userId={userId}
            updates={data.updates}
          />
          <Fix key={order.id} fix={data.fix} inline />
        </>
      )}
    </View>
  );
}
const tripGPS = Platform.OS === "android" && NativeModules.TripGPS;
let tripSerial = 0;
export function RiderTrip({ order, token, refresh }) {
  const [amount, setAmount] = useState("");
  const matched = /^[0-9]+$/.test(amount) && Number(amount) === order.due;
  const [received, setReceived] = useState(null);
  const cash = order.due > 0;
  const confirmed =
    Number.isSafeInteger(order.due) &&
    (order.due === 0 || received === order.due);
  const [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [sharing, setSharing] = useState(true);
  const [phase, setPhase] = useState(null);
  const status = phase || order.status;
  const submitting = useRef(false);
  const pickupMonitor = useRef(null);
  function releaseMonitor() {
    pickupMonitor.current?.();
    pickupMonitor.current = null;
  }
  const [message, setMessage] = useState(""),
    [gps, setGps] = useState("");
  const [sharedFix, setSharedFix] = useState(null);
  const [showMap, setShowMap] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      releaseMonitor();
    };
  }, []);
  useEffect(() => {
    if (status !== "out_for_delivery") return;
    if (!sharing) {
      releaseMonitor();
      const retry = () => {
        if (AppState.currentState === "active") setSharing(true);
      };
      const timer = setInterval(retry, 15000);
      const listener = AppState.addEventListener("change", retry);
      return () => {
        clearInterval(timer);
        listener.remove();
      };
    }
    let active = true,
      generation = 0,
      subscription,
      lastSent = 0,
      pending = false,
      watchdog;
    function stop() {
      generation++;
      clearTimeout(watchdog);
      subscription?.remove();
      subscription = undefined;
    }
    async function start() {
      stop();
      if (
        !active ||
        (AppState.currentState !== "active" && !pickupMonitor.current)
      )
        return;
      const cycle = generation;
      const current = () =>
        active &&
        cycle === generation &&
        (tripGPS || AppState.currentState === "active");
      lastSent = 0;
      setSharedFix(null);
      setGps("Finding your location…");
      function waitForFix() {
        clearTimeout(watchdog);
        watchdog = setTimeout(() => {
          if (current()) {
            setSharedFix(null);
            setGps(
              "Waiting for a fresh GPS signal. Keep location on and try outdoors.",
            );
          }
        }, 30000);
      }
      async function onFix(fix) {
        if (
          !current() ||
          pending ||
          Date.now() - lastSent < 10000 ||
          !Number.isFinite(fix.timestamp) ||
          Math.abs(Date.now() - fix.timestamp) > 30000 ||
          !Number.isFinite(fix.coords.latitude) ||
          !Number.isFinite(fix.coords.longitude)
        )
          return;
        waitForFix();
        pending = true;
        lastSent = Date.now();
        try {
          const ok = await rpc("share_trip_fix", token, {
            p_order: order.id,
            p_lat: fix.coords.latitude,
            p_lon: fix.coords.longitude,
          });
          if (!current()) return;
          setGps(
            ok
              ? "Location shared at " + new Date().toLocaleTimeString()
              : "Location sharing stopped. Refresh the assignment.",
          );
          if (!ok) setSharing(false);
          else
            setSharedFix({
              lat: fix.coords.latitude,
              lon: fix.coords.longitude,
              at: new Date(fix.timestamp).toISOString(),
            });
        } catch (error) {
          if (current() && !error.transient) {
            setSharing(false);
            setGps("Location sharing stopped. Refresh the assignment.");
            return;
          }
          if (current())
            setGps(
              "Location found. Could not share it. Check your connection. Retrying…",
            );
        } finally {
          pending = false;
        }
      }
      try {
        const enabled = await Location.hasServicesEnabledAsync();
        if (!current()) return;
        if (!enabled) {
          setGps("Turn on the phone’s location services, tracking will retry.");
          setSharing(false);
          return;
        }
        waitForFix();
        if (tripGPS) {
          const id = String(++tripSerial);
          const listener = DeviceEventEmitter.addListener(
            "tripPosition",
            (event) => {
              if (event.id !== id || !current()) return;
              if (!event.timestamp) {
                setSharing(false);
                setGps("GPS interrupted. Enable precise location. Retrying…");
                return;
              }
              void onFix({ timestamp: event.timestamp, coords: event });
            },
          );
          subscription = {
            remove() {
              listener.remove();
              tripGPS.stop(id);
            },
          };
          await tripGPS.start(id);
          if (current()) releaseMonitor();
          return;
        }
        const watcher = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            timeInterval: 5000,
            distanceInterval: 0,
          },
          onFix,
          () => {
            if (current()) {
              setGps("Check precise location permission, tracking will retry.");
              setSharing(false);
            }
          },
        );
        if (current()) subscription = watcher;
        else watcher.remove();
      } catch {
        if (current()) {
          setSharing(false);
          setGps("Could not start GPS. Check location settings and try again.");
        }
      }
    }
    void start();
    const sub = AppState.addEventListener("change", (state) => {
      if (tripGPS && subscription) return;
      if (state === "active") void start();
      else stop();
    });
    return () => {
      active = false;
      stop();
      sub.remove();
    };
  }, [sharing, status, order.id, token]);
  async function enableGps() {
    const access = await Location.requestForegroundPermissionsAsync();
    if (!access.granted || access.android?.accuracy === "coarse")
      throw Error("Allow precise location in Settings to start delivery.");
    if (
      tripGPS &&
      Platform.Version >= 33 &&
      (await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      )) !== PermissionsAndroid.RESULTS.GRANTED
    )
      throw Error("Allow notifications to show active trip tracking.");
    if (!(await Location.hasServicesEnabledAsync()))
      throw Error("Turn on phone location and try again.");
    setSharing(true);
  }
  async function pickup() {
    await enableGps();
    if (!alive.current) throw Error("Pickup cancelled.");
    setMessage("Starting trip GPS…");
    let timer,
      started = false,
      interrupted = false;
    try {
      // Start the actual Android trip service before pickup. Keep it running
      // until the continuous upload listener takes ownership after confirmation.
      const position = tripGPS
        ? new Promise((resolve, reject) => {
            const id = String(++tripSerial);
            const listener = DeviceEventEmitter.addListener(
              "tripPosition",
              (event) => {
                if (event.id !== id) return;
                if (!event.timestamp) {
                  interrupted = true;
                  reject(Error("Turn on precise GPS and retry pickup."));
                  return;
                }
                const fix = { coords: event, timestamp: event.timestamp };
                try {
                  pickupArgs(order.id, fix);
                  resolve(fix);
                } catch {
                  /* wait for a better fix */
                }
              },
            );
            pickupMonitor.current = () => {
              listener.remove();
              tripGPS.stop(id);
              reject(Error("GPS check ended."));
            };
            tripGPS
              .start(id)
              .catch(() =>
                reject(Error("Could not start trip GPS. Retry pickup.")),
              );
          })
        : Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.High,
          });
      const fix = await Promise.race([
        position,
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(Error("GPS timed out. Move outdoors and try again.")),
            30000,
          );
        }),
      ]);
      clearTimeout(timer);
      const providers = await Location.getProviderStatusAsync();
      if (
        !alive.current ||
        interrupted ||
        AppState.currentState !== "active" ||
        !providers.locationServicesEnabled ||
        providers.gpsAvailable === false
      )
        throw Error("Keep GPS on and the app open during pickup.");
      const result = await rpc(
        "pickup_with_location",
        token,
        pickupArgs(order.id, fix),
      );
      started = result === "out_for_delivery" && alive.current;
      return result;
    } finally {
      clearTimeout(timer);
      if (!started) releaseMonitor();
    }
  }
  async function handoff(action) {
    if (busy || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result =
        action === "pickup"
          ? await pickup()
          : await rpc("rider_handoff", token, {
              p_order: order.id,
              p_action:
                action === "deliver" && cash ? "collect:" + received : action,
              p_code: action === "deliver" ? code : null,
            });
      if (!alive.current) return;
      if (result === "out_for_delivery" || result === "delivered") {
        setCode("");
        setMessage("");
        setPhase(result);
        setSharing(result === "out_for_delivery");
        await refresh(result);
      } else {
        setMessage(
          result === "location_required"
            ? "Fresh GPS required. Retry pickup."
            : result === "locked"
              ? "Too many attempts. Try again in 10 minutes."
              : result === "invalid_code"
                ? "Incorrect delivery code."
                : "This handoff is unavailable. Refresh the assignment.",
        );
      }
    } catch (e) {
      if (alive.current) setMessage(e.message);
    } finally {
      submitting.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <View style={{ gap: 8 }}>
      {status === "ready" ? (
        <>
          <Text style={ui.muted}>
            Confirm pickup starts GPS. Your customer and restaurant see your
            location until delivery, even while you use other apps on Android.
          </Text>
          <Button
            disabled={busy || !Number.isSafeInteger(order.due)}
            onPress={() => handoff("pickup")}
          >
            Confirm pickup
          </Button>
        </>
      ) : status === "delivered" ? (
        <Text style={ui.text}>Delivered · Tracking stopped</Text>
      ) : (
        <>
          <Text style={ui.muted}>
            Trip GPS required until delivery. Keep location on.
          </Text>
          {!sharing && (
            <Button
              secondary
              onPress={() => enableGps().catch((e) => setGps(e.message))}
            >
              Retry GPS
            </Button>
          )}
          {!!gps && <Text style={ui.muted}>{gps}</Text>}
          {sharing && (
            <Button secondary onPress={() => setShowMap((value) => !value)}>
              {showMap ? "Hide trip map" : "Show trip map"}
            </Button>
          )}
          {sharing && showMap && <Fix fix={sharedFix} inline />}
          <TripContact order={order.id} token={token} />
          {cash && !confirmed && (
            <>
              <Text style={ui.heading}>Collect ₹{order.due} in cash</Text>
              <Text style={ui.muted}>
                Enter only the amount kept after giving change.
              </Text>
              <TextInput
                style={ui.input}
                keyboardType="number-pad"
                placeholder="Cash collected (₹)"
                accessibilityLabel="Cash collected"
                maxLength={9}
                value={amount}
                onChangeText={setAmount}
              />
              {!!amount && !matched && (
                <Text style={ui.error}>
                  Enter exactly ₹{order.due} to continue.
                </Text>
              )}
              <Button
                disabled={busy || !matched}
                onPress={() => {
                  Keyboard.dismiss();
                  setReceived(Number(amount));
                }}
              >
                Confirm cash received
              </Button>
            </>
          )}
          {cash && confirmed && (
            <Button
              secondary
              disabled={busy}
              onPress={() => {
                setReceived(null);
                setCode("");
                setMessage("");
              }}
            >
              {"₹" + received + " received · Edit"}
            </Button>
          )}
          {confirmed && (
            <>
              {order.due === 0 && (
                <Text style={ui.text}>Paid · Do not collect cash</Text>
              )}
              <TextInput
                style={ui.input}
                placeholder="Customer’s 6-digit delivery code"
                accessibilityLabel="Delivery code"
                keyboardType="number-pad"
                maxLength={6}
                value={code}
                onChangeText={(value) => {
                  const digits = value.replace(/\D/g, "");
                  setCode(digits);
                  if (digits.length === 6) Keyboard.dismiss();
                }}
              />
              <Button
                disabled={busy || !confirmed || code.length !== 6}
                onPress={() => handoff("deliver")}
              >
                Verify and mark delivered
              </Button>
            </>
          )}
        </>
      )}
      {!!message && <Text style={ui.error}>{message}</Text>}
    </View>
  );
}
