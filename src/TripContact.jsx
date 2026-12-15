import React, { useEffect, useRef, useState } from "react";
import {
  AppState,
  DeviceEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Modal,
  View,
  Vibration,
} from "react-native";
import * as Notifications from "expo-notifications";
import * as Store from "expo-secure-store";
import { restoreCustomer, guestCustomer } from "./customer-api";
import { riderRequest } from "./rider-api";
import { Button, ui } from "./ui";
import { Text } from "./Language";

const voice = NativeModules.TripVoice;
const choices = {
  rider: {
    moving: "On my way",
    traffic: "Delayed in traffic",
    address: "Please meet me at the entrance",
    arrived: "I have arrived",
  },
  customer: {
    coming: "Coming downstairs",
    gate: "Waiting at the gate",
    wait: "Please wait a minute",
  },
};
async function credentials(token, userId) {
  if (token) return { token };
  if (userId?.startsWith("guest.")) {
    if ((await guestCustomer())?.id !== userId) throw Error();
    const nonce = await Store.getItemAsync("customer.device." + userId);
    if (!nonce) throw Error();
    return { guest: nonce };
  }
  const session = await restoreCustomer();
  if (!session?.token || (userId && session.user.id !== userId)) throw Error();
  return { token: session.token };
}
async function signal(auth, order, action, id, sdp) {
  return riderRequest("/rest/v1/rpc/hpa_trip_call", auth.token, {
    p_order: order,
    p_action: action,
    p_id: id || null,
    p_sdp: sdp || null,
    p_guest: auth.guest || null,
  });
}
const invite = "hpaLocalVoice";
const mic = async () =>
  (await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
  )) === PermissionsAndroid.RESULTS.GRANTED;
export function TripContact({ order, token, userId, updates }) {
  const side = token ? "rider" : "customer";
  const guest = userId?.startsWith("guest.");
  const [notes, setNotes] = useState(null),
    [open, setOpen] = useState(false),
    [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  const [alerts, setAlerts] = useState(false);
  const alertKey = "trip.alerts." + order;
  useEffect(() => {
    if (guest)
      Store.getItemAsync(alertKey)
        .then((v) => setAlerts(v === "on"))
        .catch(() => {});
  }, [guest, order]);
  async function toggleAlerts() {
    setBusy(true);
    setMessage("");
    try {
      const auth = await credentials(null, userId);
      let device = null;
      if (!alerts) {
        await Notifications.setNotificationChannelAsync("orders", {
          name: "Order updates",
          importance: Notifications.AndroidImportance.HIGH,
          sound: "default",
        });
        if (!(await Notifications.requestPermissionsAsync()).granted)
          throw Error();
        device = (await Notifications.getDevicePushTokenAsync()).data;
      }
      if (
        !(await riderRequest("/rest/v1/rpc/hpa_guest_call_alert", null, {
          p_order: order,
          p_guest: auth.guest,
          p_token: device,
        }))
      )
        throw Error();
      setAlerts(!alerts);
      await (
        alerts
          ? Store.deleteItemAsync(alertKey)
          : Store.setItemAsync(alertKey, "on")
      ).catch(() => {});
    } catch {
      setMessage("Could not change alerts. Keep Track order open.");
    } finally {
      setBusy(false);
    }
  }
  async function update(note) {
    const version = ++revision.current;
    const auth = await credentials(token, userId);
    const result = await riderRequest(
      "/rest/v1/rpc/hpa_trip_updates",
      auth.token,
      { p_order: order, p_note: note },
    );
    if (!result) throw Error();
    if (revision.current === version) setNotes(result);
  }
  useEffect(() => {
    let active = true,
      pending = false;
    async function check() {
      if (pending || AppState.currentState !== "active") return;
      pending = true;
      try {
        const auth = await credentials(token, userId);
        const ring = await signal(auth, order, "poll");
        if (active && ring?.incoming && !ring.accepted)
          DeviceEventEmitter.emit(invite, { order, auth, ring, side });
        if (active && !guest) await update(null);
      } catch {
      } finally {
        pending = false;
      }
    }
    check();
    const timer = setInterval(check, 8000);
    return () => {
      active = false;
      clearInterval(timer);
      revision.current++;
    };
  }, [order, token, userId]);
  async function act(note) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (note) {
        await update(note);
        setOpen(false);
        return;
      }
      const auth = await credentials(token, userId);
      if (!(await mic())) {
        setMessage("Allow microphone access to call.");
        return;
      }
      const ring = await signal(auth, order, "ring");
      if (!ring) {
        setMessage("Call unavailable. Wait 30 seconds and retry.");
        return;
      }
      DeviceEventEmitter.emit(invite, { order, auth, ring, side });
    } catch {
      setMessage(
        "Could not connect. Check your network and retry in 10 seconds.",
      );
    } finally {
      setBusy(false);
    }
  }
  const feed = guest ? updates : notes;
  return (
    <View style={{ gap: 8 }}>
      {["rider", "customer"].map(
        (role) =>
          feed?.[role] && (
            <Text accessibilityLiveRegion="polite" key={role} style={ui.text}>
              {role === side ? "You" : role === "rider" ? "Rider" : "Customer"}{" "}
              · {choices[role][feed[role]]} ·{" "}
              {new Date(feed[role + "At"]).toLocaleTimeString()}
            </Text>
          ),
      )}
      <View style={ui.row}>
        {voice && (
          <Button secondary disabled={busy} onPress={() => act()}>
            {token ? "Call customer" : "Call rider"}
          </Button>
        )}
        {!guest && (
          <Button secondary disabled={busy} onPress={() => setOpen(!open)}>
            {open ? "Close" : "Quick update"}
          </Button>
        )}
      </View>
      {voice && (
        <Text style={ui.muted}>
          Internet audio · Numbers hidden. Direct calls may expose your IP to
          the other device. Both phones need this update. Enable alerts for
          incoming calls.
        </Text>
      )}
      {guest && voice && (
        <Button secondary disabled={busy} onPress={toggleAlerts}>
          {alerts ? "Turn off trip alerts" : "Enable call alerts for this trip"}
        </Button>
      )}
      {open &&
        Object.entries(choices[side]).map(([k, label]) => (
          <Button key={k} secondary disabled={busy} onPress={() => act(k)}>
            {label}
          </Button>
        ))}
      {!!message && <Text style={ui.error}>{message}</Text>}
    </View>
  );
}
export function VoiceHost({ token }) {
  const [call, setCall] = useState(null);
  const current = useRef(null);
  useEffect(() => {
    if (!voice) return;
    let active = true;
    function show(data) {
      if (!active || current.current || AppState.currentState === "background")
        return;
      current.current = data.ring.id;
      setCall(data);
    }
    let checking=false;
    async function checkRing(){
      if(!active || checking || !voice.ringing)return;
      checking=true;
      try{
        const data=JSON.parse(await voice.ringing());
        if(!data || data.role!==(token?"rider":"customer"))return;
        if(data.choice==="decline"){
          const guest=data.guest==="yes"?await guestCustomer():null;
          const auth=await credentials(token,guest?.id);
          await signal(auth,data.order,"end",data.call);
          voice.silence(data.call);
          return;
        }
        if(!current.current && AppState.currentState==="active")await notification(data);
      }catch{}finally{checking=false}
    }
    const watch=setInterval(checkRing,1200);
    const resume=AppState.addEventListener("change",s=>{if(s==="active")checkRing()});
    checkRing();
    async function notification(data) {
      if (
        data?.kind !== "trip_call" ||
        data.role !== (token ? "rider" : "customer") ||
        !data.order ||
        !data.call
      )
        return;
      try {
        const guest = data.guest === "yes" ? await guestCustomer() : null;
        if (data.guest === "yes" && !guest) return;
        const auth = await credentials(token, guest?.id);
        const ring = await signal(auth, data.order, "poll", data.call);
        if (ring?.incoming && !ring.accepted)
          show({ order: data.order, auth, ring, side: data.role, autoAnswer:data.choice==="answer" });
        else voice.silence?.(data.call);
      } catch {}
    }
    const response = (r) =>
      notification(r?.notification?.request?.content?.data);
    const listeners = [
      DeviceEventEmitter.addListener(invite, show),
      Notifications.addNotificationResponseReceivedListener(response),
      Notifications.addNotificationReceivedListener((n) =>
        notification(n.request.content.data),
      ),
    ];
    response(Notifications.getLastNotificationResponse());
    return () => {
      clearInterval(watch);resume.remove();
      active = false;
      listeners.forEach((l) => l.remove());
    };
  }, [token]);
  return call ? (
    <VoiceSession
      key={call.ring.id}
      {...call}
      close={() => {
        current.current = null;
        setCall(null);
      }}
    />
  ) : null;
}
function VoiceSession({ ring, order, auth, side, close, autoAnswer }) {
  const [state, setState] = useState(
    ring.incoming ? "Incoming call" : "Calling…",
  );
  const [muted, setMuted] = useState(false);
  const mute = useRef(false),
    accepted = useRef(!ring.incoming),
    finished = useRef(false),
    ending = useRef(false);
  const id = ring.id;
  const otherDevice = useRef(false);
  function end() {
    if (finished.current) return;
    finished.current = true;
    Vibration.cancel();
    voice.silence?.(id);
    voice.stop(id);
    if (!otherDevice.current) signal(auth, order, "end", id).catch(() => {});
  }
  function fail(label) {
    if (finished.current) return;
    end();
    setState(label);
  }
  async function answer() {
    if (ending.current) return;
    ending.current = true;
    voice.silence?.(id);
    try {
      if (!(await mic())) return fail("Microphone permission required");
      if (finished.current) return;
      if (!(await signal(auth, order, "accept", id))) {
        otherDevice.current = true;
        return fail("Call expired");
      }
      accepted.current = true;
      Vibration.cancel();
      setState("Connecting…");
    } catch {
      fail("Cannot answer call");
    }
  }
  useEffect(() => {
    let timer,
      started = 0,
      sent = false,
      connected = false;
    if(autoAnswer) setTimeout(()=>{if(!finished.current)answer()},450);
    else if (ring.incoming) Vibration.vibrate([0, 400, 400, 400]);
    async function tick() {
      try {
        if(ring.incoming && !accepted.current && !ending.current && voice.ringing){
          const pending=JSON.parse(await voice.ringing());
          if(pending?.call===id && pending.choice==="decline")return hang();
          if(!autoAnswer && pending?.call===id && pending.choice==="answer" && AppState.currentState==="active")await answer();
        }
        const status = await signal(auth, order, "poll", id);
        if (finished.current) return;
        if (!status) return fail("Call ended or expired");
        if (status.accepted) {
          if (!accepted.current && !ending.current) {
            otherDevice.current = true;
            return fail("Answered on another device");
          }
          if (!accepted.current) {
            timer = setTimeout(tick, 500);
            return;
          }
          if (!started) {
            started = Date.now();
            setState("Connecting…");
            await voice.start(id, !ring.incoming);
          }
          if (finished.current) return;
          const result = JSON.parse(
            (await voice.poll(
              id,
              !ring.incoming,
              status.remote,
              mute.current,
            )) || "null",
          );
          if (finished.current) return;
          if (
            result?.state === "failed" ||
            (!connected && Date.now() - started > 25000)
          )
            return fail("Could not connect. Try another network.");
          if (result?.local && !sent) {
            if (
              !(await signal(
                auth,
                order,
                ring.incoming ? "answer" : "offer",
                id,
                result.local,
              ))
            )
              return fail("Call expired");
            sent = true;
          }
          if (result?.state === "connected") {
            connected = true;
            setState("Connected");
          }
          if (result?.state === "disconnected") return fail("Connection lost");
        }
        if (!finished.current)
          timer = setTimeout(tick, connected ? 2400 : 1000);
      } catch {
        fail("Call interrupted");
      }
    }
    tick();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background" && started) fail("Call ended");
    });
    const limit = setTimeout(() => fail("Call ended"), 355000);
    return () => {
      clearTimeout(timer);
      clearTimeout(limit);
      sub.remove();
      end();
    };
  }, []);
  const hang = () => {
    end();
    close();
  };
  return (
    <Modal transparent onRequestClose={hang}>
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          backgroundColor: "#101916cc",
          padding: 20,
        }}
      >
        <View style={ui.card}>
          <Text style={ui.heading}>
            {side === "rider" ? "Customer" : "Delivery partner"} · {state}
          </Text>
          <Text style={ui.muted}>
            Internet call · Keep this screen open. Personal numbers are hidden.
            Direct calls may reveal your network IP to the other device.
          </Text>
          {state === "Incoming call" && (
            <Button onPress={answer}>Accept</Button>
          )}
          {state === "Connected" && (
            <Button
              secondary
              onPress={() => {
                mute.current = !muted;
                setMuted(!muted);
                voice
                  .poll(id, !ring.incoming, null, !muted)
                  .catch(() => fail("Call interrupted"));
              }}
            >
              {muted ? "Unmute" : "Mute"}
            </Button>
          )}
          <Button secondary onPress={hang}>
            {finished.current
              ? "Close"
              : state === "Incoming call"
                ? "Decline"
                : "End call"}
          </Button>
        </View>
      </View>
    </Modal>
  );
}
