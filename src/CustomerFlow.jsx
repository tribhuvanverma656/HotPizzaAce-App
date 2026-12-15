import DeliveryPin from "./DeliveryPin";
import FirebaseTest, { stopAlerts } from "./PushSettings";
import AccountPrivacy from "./AccountPrivacy";
import { policy, permitsMethod } from "./release-policy.mjs";
import LocationAddress from "./LocationAddress";
import { opensMenu, offersPartnerLogin } from "./customer-navigation.mjs";
import React, { useEffect, useState, useRef } from "react";
import {
  Alert,
  AppState,
  Linking,
  BackHandler,
  Image,
  Pressable,
  ScrollView, useWindowDimensions,
  
  TextInput,
  View,
} from "react-native";
import {Text} from "./Language";
import * as Print from "expo-print";
import AddressBook from "./AddressBook";
import {
  billLines,
  canCancel,
  paymentLabel,
  printableBill,
} from "./order-bill.mjs";
import { LoginChoices, Member, Help, disablePush, CoinExpiry } from "./Journey";
import { pickupSlots, rewardQuote, scheduleNote } from "./journey.mjs";
import { guestCustomer, forgetGuest } from "./customer-api";
import { TripDetails, CustomerTrip } from "./Delivery";
import { Brand, Tabs, Choice, Button, colors, ui } from "./ui";
import { money, servesPin } from "./ordering.mjs";
import { getCartTotals, isCouponActive } from "./pricing.mjs";
import {
  commerce,
  restoreCustomer,
  googleLogin,
  logoutCustomer,
  placeOrder,
  payOrder,
} from "./customer-api";

import { orderProgress, statusNames } from "./order-progress.mjs";

function ProgressTimeline({ order }) {
  const steps = orderProgress(order.fulfillment, order.status);
  if (!steps.length) return null;
  return (
    <View style={ui.card}>
      <Text style={ui.heading}>Order progress</Text>
      {steps.map(({ id, label, state }) => {
        const completed = state === "current" && ["delivered", "picked_up"].includes(id);
        const current = state === "current" && !completed;
        const color = current
          ? colors.red
          : state === "done" || completed
            ? colors.green
            : colors.muted;
        return (
          <View
            key={id}
            accessible
            accessibilityLabel={label + ", " + (completed ? "done" : state)}
            style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
          >
            <Text style={{ width: 20, textAlign: "center", color }}>
              {current ? "●" : state === "done" || completed ? "✓" : "○"}
            </Text>
            <Text
              style={[
                ui.text,
                { flex: 1, color, fontWeight: current ? "700" : "400" },
              ]}
            >
              {label}
            </Text>
            {current && <Text style={[ui.muted, { color }]}>Current</Text>}
          </View>
        );
      })}
    </View>
  );
}
function Field({ label, ...props }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={ui.muted}>{label}</Text>
      <TextInput accessibilityLabel={label} style={ui.input} {...props} />
    </View>
  );
}
const emptyDetails = {
  name: "",
  phone: "",
  address: "",
  locality: "",
  postalCode: "",
  landmark: "",
  instructions: "",
};

export default function CustomerFlow({
  enterPartner,
  initial,
  go,
  preference,
  setPreference,
  onFavourites,
  onLogout,
  onIdentity,
  cart,
  menu,
  onBack,
  onPlaced,
  onReorder,
}) {
  const [screen, setScreen] = useState(initial),
    [user, setUser] = useState(null),
    [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [order, setOrder] = useState(null),
    [orders, setOrders] = useState(null);
  const {height} = useWindowDimensions();
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [details, setDetails] = useState(emptyDetails);
  const [emailOpen, setEmailOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const [coupon, setCoupon] = useState("");
  const [rule, setRule] = useState(null),
    [slot, schedule] = useState(null),
    [guest, setGuest] = useState(null);
  const [paying, setPaying] = useState(false);
  useEffect(() => {
    setRule(null);
  }, [user, screen]);
  useEffect(() => {
    if (screen === "checkout" && paying) return;
    if (!user || user.guest || !["login", "entry", "checkout"].includes(screen))
      return;
    let active = true,
      loading = false;
    async function updateBalance() {
      if (!active || loading || AppState.currentState !== "active" ||
          (screen === "checkout" && lock.current)) return;
      loading = true;
      try {
        const latest = await commerce(user.id, ["ace"]);
        if (active && (screen !== "checkout" || !lock.current)) {
          setRule(latest);
          setCoupon((current) =>
            current.startsWith("ACERWD") &&
            (current !== "ACERWD" + latest.revision ||
              latest.balance < latest.cost)
              ? ""
              : current,
          );
        }
      } catch {
        // Keep the last confirmed balance during transient network failures.
      } finally {
        loading = false;
      }
    }
    updateBalance();
    const timer = setInterval(updateBalance, screen === "checkout" ? 10000 : 5000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") updateBalance();
    });
    return () => {
      active = false;
      clearInterval(timer);
      sub.remove();
    };
  }, [user, screen, paying]);
  const settings = menu?.branch.settings;
  const [fulfillment, setFulfillment] = useState(
    settings?.[preference + "Enabled"]
      ? preference
      : settings?.pickupEnabled
        ? "pickup"
        : "delivery",
  );
  const [pin,setPin]=useState(null);
  const pinKey=JSON.stringify([menu?.branch.id,user?.id,details.address,details.locality,details.postalCode,details.landmark]);
  const confirmed=pin?.key===pinKey?pin.point:null;
  useEffect(()=>{setPin(null)},[pinKey,fulfillment,screen]);
  const methods = (settings?.paymentMethods || []).filter(
    (m) => permitsMethod(m, policy, settings.paymentMethods) && (m === "cash" || menu?.online),
  );
  const [method, setMethod] = useState(methods[0] || "");
  const lock = useRef(false);

  const back = () => {
    if (lock.current) return;
    if (bookOpen) {
      setBookOpen(false);
      return;
    }
    if (screen === "checkout" && paying) {
      setPaying(false);
      setError("");
      return;
    }
    if (screen === "track") {
      setOrder(null);
      setError("");
      setScreen("orders");
    } else onBack();
  };
  useEffect(() => {
    const h = BackHandler.addEventListener("hardwareBackPress", () => {
      if (screen === "entry" && !bookOpen && !lock.current) return false;
      back();
      return true;
    });
    return () => h.remove();
  });
  function identify(info, signedInNow = false) {
    onIdentity(info?.user && !info.user.guest ? info.user.id : null);
    if (opensMenu(screen, info?.user, signedInNow)) {
      go("Home");
      return;
    }
    setBookOpen(false);
    setUser(info?.user || null);
    if (info?.user)
      setDetails((prev) => ({
        ...prev,
        name:
          prev.name ||
          info.user.user_metadata?.full_name ||
          info.user.user_metadata?.name ||
          "",
      }));
    setPassword("");
  }
  useEffect(() => {
    let active = true;
    restoreCustomer()
      .then(async (s) => {
        if (s) return s;
        const saved = await guestCustomer();
        if (active) setGuest(saved);
        return saved && screen === "orders" ? { user: saved } : null;
      })
      .then((s) => {
        if (active) identify(s);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function run(fn) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(
        e.message || "Unable to complete the request. Please try again.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const orderId = order?.id;
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!user || !["orders", "track"].includes(screen)) return;
    let active = true,
      inFlight = false;
    async function refresh() {
      if (
        !active ||
        inFlight ||
        lock.current ||
        AppState.currentState === "background"
      )
        return;
      inFlight = true;
      try {
        const result = await commerce(
          user.id,
          screen === "track" ? ["orders", orderId] : ["orders"],
        );
        if (active && !lock.current) {
          if (screen === "track")
            setOrder((prev) =>
              prev?.id === result.order?.id &&
              (prev.version || 0) <= (result.order.version || 0)
                ? {
                    ...result.order,
                    guestTrip: result.guestTrip,
                    tripUnavailable: result.tripUnavailable,
                  }
                : prev,
            );
          else setOrders(result.orders);
        }
      } catch (e) {
        if (active) {
          setError(e.message);
          if (user.guest)
            setOrder((o) =>
              o ? { ...o, guestTrip: null, tripUnavailable: true } : null,
            );
        }
      } finally {
        inFlight = false;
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
  }, [user, screen, orderId, reload]);
  const field = (key, label, options = {}) => (
    <Field
      label={label}
      value={details[key]}
      onChangeText={(value) =>
        setDetails((prev) => ({ ...prev, [key]: value }))
      }
      {...options}
    />
  );
  let contents;
  if (loading) contents = <Text style={ui.text}>Checking your account…</Text>;
  else if (!user)
    contents = (
      <>
        {screen === "entry" && !emailOpen ? (
          <>
            <Brand title="Make every day delicious" />
            <Image
              source={require("../assets/menu/ace_paneer_vegi.jpg")}
              style={{ width: "100%", height: Math.max(100,Math.min(174,height*0.18)), borderRadius: 15 }}
            />
            <Text style={ui.title}>Big flavour.{"\n"}Your kind of pizza.</Text>
          </>
        ) : (
          <>
            <Brand title="Customer login" />
            <Text style={ui.title}>Your favourites await.</Text>
          </>
        )}
        <LoginChoices clear={() => setError("")} run={run} busy={busy} identify={identify}
          error={error} value={email} setValue={setEmail} password={password}
          setPassword={setPassword} emailOpen={emailOpen} setEmailOpen={setEmailOpen}
          staging={policy.staging} google={()=>run(async()=>identify(await googleLogin(),true))}/>
        {screen === "checkout" && (
          <>
            <Button
              disabled={busy}
              onPress={() =>
                run(async () => identify({ user: await guestCustomer(true) }))
              }
            >
              Continue as guest
            </Button>
            <Text style={ui.muted}>
              Guest orders and delivery codes are available on this device. Keep
              the app installed.
            </Text>
          </>
        )}
        {guest && screen !== "checkout" && (
          <Button secondary onPress={() => go("Orders")}>
            My guest orders
          </Button>
        )}
        <FirebaseTest busy={busy} />
        {screen === "entry" && (
          <Pressable accessibilityRole="button" disabled={busy} onPress={onBack}
            style={{alignSelf:"center",justifyContent:"center",minHeight:44}}>
            <Text style={{fontWeight:"700",fontSize:15,color:"#19211E"}}>Explore menu</Text>
          </Pressable>
        )}
      </>
    );
  else if (bookOpen)
    contents = (
      <AddressBook
        branch={menu?.branch}
        key={user.id}
        userId={user.id}
        draft={screen === "checkout" ? details : null}
        onChoose={
          screen === "checkout"
            ? (address) => {
                setDetails({ ...emptyDetails, ...address });
                setBookOpen(false);
              }
            : undefined
        }
        onClose={() => setBookOpen(false)}
      />
    );
  else if (screen === "login" || screen === "entry")
    contents = (
      <>
        <Brand title="Your account" />
        <Text style={ui.title}>
          Hello, {details.name.trim().split(" ")[0] || "pizza lover"}.
        </Text>
        <Text style={ui.text}>{user.email || user.phone}</Text>
        <Member user={user} rule={rule} busy={busy} run={run} />
        <AccountPrivacy />
        <Choice
          title="Saved addresses"
          detail="Home, work and everywhere in between"
          onPress={() => setBookOpen(true)}
        />
        <Choice
          title="Your favourites"
          detail="Your saved picks on this device"
          onPress={onFavourites}
        />

        <Choice
          title="My orders"
          detail="Track your order or view a receipt"
          onPress={() => go("Orders")}
        />
        <Button
          secondary
          disabled={busy}
          onPress={() =>
            run(async () => {
              await stopAlerts(user.id, 'customer');
              await disablePush(user.id).catch(() => {});
              await logoutCustomer();
              onLogout();
              setEmailOpen(false);
              setEmail("");
              setPassword("");
              setUser(null);
              setOrder(null);
              setOrders(null);
              setDetails(emptyDetails);
            })
          }
        >
          Sign out
        </Button>
      </>
    );
  else if (screen === "orders")
    contents = (
      <>
        <Brand title="Your orders" />
        {user.guest && (
          <>
            <Text style={ui.muted}>Guest orders on this device</Text>
            <Button
              secondary
              onPress={() =>
                Alert.alert(
                  "Forget guest orders?",
                  "You will lose access to these orders and delivery codes on this device.",
                  [
                    { text: "Keep orders" },
                    {
                      text: "Forget",
                      style: "destructive",
                      onPress: () =>
                        run(async () => {
                          await forgetGuest();
                          setOrders(null);
                          setUser(null);
                          setGuest(null);
                          onBack();
                        }),
                    },
                  ],
                )
              }
            >
              Forget guest orders
            </Button>
          </>
        )}
        <Text style={ui.title}>Every happy box.</Text>
        <Button
          secondary
          onPress={() => {
            setError("");
            setReload((n) => n + 1);
          }}
        >
          Refresh orders
        </Button>
        {orders === null ? (
          <Text style={ui.muted}>Loading orders…</Text>
        ) : !orders.length ? (
          <Text style={ui.muted}>Your orders will appear here.</Text>
        ) : (
          orders.map((o) => (
            <View key={o.id} style={ui.card}>
              <Text style={ui.heading}>{o.number}</Text>
              <Text style={ui.text}>
                {o.branchName} · {statusNames[o.status] || o.status} ·{" "}
                {money(o.total)}
              </Text>
              <Button
                secondary
                onPress={() => {
                  setError("");
                  setOrder(o);
                  setScreen("track");
                }}
              >
                Track order
              </Button>
            </View>
          ))
        )}
      </>
    );
  else if (screen === "track" && order)
    contents = (
      <>
        <Brand title="Track your order" />
        <View style={[ui.card, { backgroundColor: ["cancelled", "rejected"].includes(order.status) ? "#FDEBE5" : "#E7F3E9" }]}>
          <Text style={ui.heading}>{order.number}</Text>
          <Text style={ui.text}>
            {order.branchName} ·{" "}
            {order.fulfillment === "pickup" ? "Pickup" : "Delivery"}
          </Text>
          <Text style={ui.heading}>
            {statusNames[order.status] || order.status}
          </Text>
          <Text style={ui.text}>Payment · {paymentLabel(order)}</Text>
          <Text style={ui.text}>Total · {money(order.total)}</Text>
        </View>
        <ProgressTimeline order={order} />
        {order.fulfillment === "pickup" &&
          (!!order.customer?.instructions || order.status === "ready") && (
            <View style={[ui.card, { backgroundColor: "#E7F3E9" }]}>
              {!!order.customer?.instructions && (
                <Text style={ui.text}>{order.customer.instructions}</Text>
              )}
              {order.status === "ready" && (
                <Text style={ui.heading}>Show at counter · {order.number}</Text>
              )}
            </View>
          )}
        <Help key={order.id} order={order} user={user} busy={busy} run={run} />
        <Button secondary onPress={() => run(() => onReorder(order))}>
          Order again
        </Button>
        <View style={ui.card}>
          <Text style={ui.heading}>Order bill</Text>
          {order.invoice?.number && (
            <Text style={ui.muted}>{order.invoice.number}</Text>
          )}
          {billLines(order).map(([label, amount]) => (
            <Text key={label} style={ui.text}>
              {label} · {money(amount)}
            </Text>
          ))}
          <Button
            secondary
            disabled={busy}
            onPress={() =>
              run(() => Print.printAsync({ html: printableBill(order) }))
            }
          >
            Print / save bill
          </Button>
        </View>
        {canCancel(order) && (
          <Button
            secondary
            disabled={busy}
            onPress={() => {
              const reviewed = order;
              Alert.alert("Cancel unpaid order?", reviewed.number, [
                { text: "Keep order", style: "cancel" },
                {
                  text: "Cancel order",
                  style: "destructive",
                  onPress: () =>
                    run(async () => {
                      try {
                        const result = await commerce(
                          user.id,
                          ["orders", reviewed.id, "cancel"],
                          { expectedVersion: reviewed.version },
                        );
                        if (result.order?.id === reviewed.id)
                          setOrder(result.order);
                      } finally {
                        setReload((n) => n + 1);
                      }
                    }),
                },
              ]);
            }}
          >
            Cancel unpaid order
          </Button>
        )}
        {order.branchPhone && (
          <Button
            secondary
            onPress={() =>
              run(() =>
                Linking.openURL(
                  "tel:" + order.branchPhone.replace(/[^+0-9]/g, ""),
                ),
              )
            }
          >
            Call restaurant
          </Button>
        )}
        {order.fulfillment === "delivery" &&
          [
            "pending",
            "confirmed",
            "preparing",
            "ready",
            "out_for_delivery",
          ].includes(order.status) &&
          (user.guest ? (
            <TripDetails key={order.id} userId={user.id}
              order={order}
              data={order.guestTrip}
              error={
                order.tripUnavailable
                  ? "Tracking unavailable. Refresh your order."
                  : ""
              }
            />
          ) : (
            <CustomerTrip key={order.id} order={order} userId={user.id} />
          ))}
        {!!policy.mode && order.paymentMode === policy.paymentMode &&
          order.status === "pending" &&
          !order.paymentReviewRequired &&
          !order.refundSyncPending &&
          !order.refund &&
          ["initiated", "failed"].includes(order.paymentStatus) && (
            <Button
              disabled={busy}
              onPress={() =>
                run(async () => {
                  const updated = await payOrder(user, order);
                  if (updated?.id === order.id) setOrder(updated);
                  setReload((n) => n + 1);
                })
              }
            >
              Pay {money(order.total)}{policy.staging ? " · test payment" : ""}
            </Button>
          )}
        <View style={ui.card}>
          {order.items?.map((i) => (
            <Text key={i.id} style={ui.text}>
              {i.quantity} × {i.name}
            </Text>
          ))}
          <Text style={ui.muted}>
            {order.fulfillment === "pickup"
              ? order.branchAddress
              : [
                  order.customer?.address,
                  order.customer?.locality,
                  order.customer?.postalCode,
                ]
                  .filter(Boolean)
                  .join(", ")}
          </Text>
        </View>
        <Button
          secondary
          disabled={busy}
          onPress={() => {
            setError("");
            setReload((n) => n + 1);
          }}
        >
          Refresh status
        </Button>
        {!order.branchPhone && settings?.phone && order.branchName === menu.branch.name && (
          <Button
            secondary
            onPress={() =>
              Linking.openURL(
                "tel:" + settings.phone.replace(/[^+0-9]/g, ""),
              ).catch(() => setError("Call " + settings.phone))
            }
          >
            Contact restaurant
          </Button>
        )}
      </>
    );
  else if (screen === "checkout" && settings) {
    const items = cart.map((line) => line.selection);
    let totals, quoteError;
    try {
      totals = getCartTotals(
        items,
        menu.products,
        rewardQuote(settings, rule, coupon),
        coupon,
        fulfillment,
      );
    } catch (e) {
      quoteError = e.message;
    }
    async function submit() {
      const customer = Object.fromEntries(
        Object.entries(details).map(([k, v]) => [k, v.trim()]),
      );
      if (customer.name.length < 2 || !/^[6-9]\d{9}$/.test(customer.phone))
        throw new Error("Enter your name and a 10-digit Indian mobile number.");
      if (fulfillment === "delivery") {
        if (customer.address.length < 8 || customer.locality.length < 2)
          throw new Error("Enter the complete delivery address and locality.");
        if (!servesPin(menu.branch, customer.postalCode))
          throw new Error(
            "This PIN code is outside the delivery area for " +
              menu.branch.name +
              ".",
          );
        if(!confirmed) throw new Error("Confirm your delivery location on the map before payment.");
        customer.deliveryPin=confirmed;
        if (totals.total < settings.minimumOrder)
          throw new Error(
            "Minimum delivery total is " + money(settings.minimumOrder) + ".",
          );
      } else {
        Object.assign(customer, {
          address: "",
          locality: "",
          postalCode: "",
          landmark: "",
        });
      }
      if (!paying) {
        setPaying(true);
        return;
      }
      if (fulfillment === "pickup")
        customer.instructions = scheduleNote(slot, customer.instructions);
      const placed = await placeOrder(user, {
        branchId: menu.branch.id,
        items,
        customer,
        fulfillment,
        paymentMethod: method,
        coupon: totals.discount ? coupon : "",
        expectedTotal: totals.total,
        expectedRoundOffPolicy: totals.roundOffPolicy,
      }, settings.paymentMethods);
      setOrder(placed);
      setScreen("track");
      onPlaced();
      if (
        method !== "cash" &&
        !!policy.mode && placed.paymentMode === policy.paymentMode &&
        placed.status === "pending" &&
        ["initiated", "failed"].includes(placed.paymentStatus)
      ) {
        const verified = await payOrder(user, placed);
        if (verified?.id === placed.id) setOrder(verified);
      }
    }
    contents = (
      <>
        {!paying ? (
          <>
            <Brand title="Checkout" />
            <Text style={ui.title}>Almost pizza time.</Text>
            <Text style={ui.muted}>
              {menu.branch.name} · Review your details before paying.
            </Text>
            <View style={ui.row}>
              {["pickup", "delivery"]
                .filter((f) => settings[f + "Enabled"])
                .map((f) => (
                  <Button
                    key={f}
                    disabled={busy}
                    selected={fulfillment === f}
                    secondary={fulfillment !== f}
                    onPress={() => {
                      setFulfillment(f);
                      setPreference(f);
                    }}
                  >
                    {f === "pickup" ? "Pickup" : "Delivery"}
                  </Button>
                ))}
            </View>
            {fulfillment === "pickup" && (
              <View style={ui.card}>
                <Text style={ui.muted}>{settings.address}</Text>
                <Text style={ui.heading}>Request a pickup time</Text>
                <Text style={ui.muted}>
                  Subject to kitchen confirmation. Wait for Ready before
                  collecting.
                </Text>
                <Button secondary={!!slot} onPress={() => schedule(null)}>
                  As soon as possible
                </Button>
                {pickupSlots().map((t) => (
                  <Button
                    key={t.time}
                    secondary={slot?.time !== t.time}
                    onPress={() => schedule(t)}
                  >
                    {t.label}
                  </Button>
                ))}
              </View>
            )}
            {fulfillment === "delivery" && !user.guest && (
              <Button
                secondary
                disabled={busy}
                onPress={() => setBookOpen(true)}
              >
                Choose or save delivery address
              </Button>
            )}
            {field("name", "Full name", { maxLength: 80 })}
            {field("phone", "Mobile number", {
              keyboardType: "phone-pad",
              maxLength: 10,
            })}
            {fulfillment === "delivery" && (
              <>
                <LocationAddress
                  branch={menu.branch}
                  disabled={busy}
                  onApply={(place) =>
                    setDetails((old) => ({ ...old, ...place }))
                  }
                />
                {field("address", "Flat / house and street", {
                  maxLength: 300,
                })}
                {field("locality", "Locality", { maxLength: 100 })}
                {field("postalCode", "PIN code", {
                  maxLength: 6,
                  keyboardType: "number-pad",
                })}
                {field("landmark", "Landmark (optional)", { maxLength: 150 })}
                <DeliveryPin key={pinKey} saved={confirmed} disabled={busy} onSave={point=>setPin(point?{key:pinKey,point}:null)}/>
              </>
            )}
            {field("instructions", "Order instructions (optional)", {
              maxLength: 300,
            })}
            {rule && (
              <View style={ui.card}>
                <Text style={ui.heading}>
                  Ace Rewards · {rule.balance} coins
                </Text>
                <CoinExpiry rule={rule} />
                <Text style={ui.muted}>
                  Use {rule.cost} coins for ₹{rule.amount} off on items worth ₹
                  {rule.amount + 1} or more. One offer per order.
                </Text>
                <Button
                  disabled={
                    !coupon.startsWith("ACERWD") &&
                    (!!coupon ||
                      rule.balance < rule.cost ||
                      !totals ||
                      totals.subtotal < (rule.amount + 1) * 100)
                  }
                  onPress={() =>
                    setCoupon(coupon ? "" : "ACERWD" + rule.revision)
                  }
                >
                  {coupon.startsWith("ACERWD")
                    ? "Remove reward"
                    : "Redeem coins"}
                </Button>
              </View>
            )}
            {!coupon.startsWith("ACERWD") && isCouponActive(settings) && (
              <View style={ui.card}>
                <Text style={ui.heading}>
                  {settings.couponPercent}% off · {settings.couponCode}
                </Text>
                <Text style={ui.muted}>
                  On items worth {money(settings.couponMinimum)} or more, up to{" "}
                  {money(settings.couponMaximum)} off.
                </Text>
                <Button
                  secondary
                  disabled={
                    busy ||
                    (!coupon &&
                      (!totals || totals.subtotal < settings.couponMinimum))
                  }
                  onPress={() => setCoupon(coupon ? "" : settings.couponCode)}
                >
                  {coupon ? "Remove coupon" : "Apply coupon"}
                </Button>
              </View>
            )}
          </>
        ) : (
          <>
            <Brand title="Payment" />
            <Text style={ui.title}>Choose how to pay.</Text>
            <Text style={ui.muted}>
              Amount payable · {totals ? money(totals.total) : "—"}
            </Text>
            <View style={{ gap: 12 }}>
              {methods.map((m) => (
                <Button
                  key={m}
                  selected={method === m}
                  secondary={method !== m}
                  disabled={busy}
                  onPress={() => setMethod(m)}
                >
                  {{ upi: "UPI", card: "Card", cash: "Cash" }[m]}
                </Button>
              ))}
            </View>
            <View style={[ui.card, { backgroundColor: "#E7F3E9" }]}>
              {fulfillment === "pickup" && slot && (
                <Text style={ui.text}>Requested pickup · {slot.label}</Text>
              )}
              {["upi", "card"].includes(method) && (
                <Text style={ui.muted}>
                  {policy.staging
                    ? "Razorpay test checkout shows the methods available on this device. Your selection is a preference. Use test details only."
                    : "Choose an available payment method in Razorpay to complete your order."}
                </Text>
              )}
              <Text style={ui.text}>One order. One payment.</Text>
              <Text style={ui.muted}>
                If payment is pending, check My orders before trying again.
              </Text>
            </View>
          </>
        )}
        <View style={ui.card}>
          {cart.map((l) => (
            <Text key={l.selection.id} style={ui.text}>
              {l.selection.quantity} × {l.name} ·{" "}
              {money(l.unit * l.selection.quantity)}
            </Text>
          ))}
          {totals && (
            <>
              <Text style={ui.text}>
                Items subtotal · {money(totals.subtotal)}
              </Text>
              {!!totals.discount && (
                <Text style={ui.text}>
                  Discount · −{money(totals.discount)}
                </Text>
              )}
              <Text style={ui.text}>
                Delivery fee · {money(totals.deliveryFee)}
              </Text>
              <Text style={ui.text}>
                GST added ·{" "}
                {money(
                  (totals.tax?.total || 0) - (totals.tax?.includedTotal || 0),
                )}
              </Text>
              {!!totals.roundOff && (
                <Text style={ui.text}>
                  Round off · {money(totals.roundOff)}
                </Text>
              )}
              <Text style={ui.heading}>Total · {money(totals.total)}</Text>
            </>
          )}
        </View>
        {!methods.length && (
          <Text style={ui.error}>Payments are currently unavailable at this restaurant.</Text>
        )}
        {quoteError && <Text style={ui.error}>{quoteError}</Text>}
        <Button
          disabled={
            busy ||
            !totals ||
            !methods.includes(method) ||
            !items.length ||
            !menu.open
          }
          onPress={() => run(submit)}
        >
          {!paying
            ? "Choose payment"
            : method === "cash"
              ? "Place order"
              : "Place order and continue to payment"}
        </Button>
      </>
    );
  }
  const showPartnerLink =
    !loading && !bookOpen && offersPartnerLogin(screen, user);
  return (
    <>
      <ScrollView
        key={screen + String(paying) + String(bookOpen)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[ui.body, { flexGrow: 1 }]}
      >
        {screen !== "entry" &&
          !bookOpen &&
          (!user || screen === "track" || screen === "checkout") && (
            <Button secondary disabled={busy} onPress={back}>
              {screen === "track" ? "Back to my orders" : "Back"}
            </Button>
          )}
        {contents}
        {busy && <Text style={ui.muted}>Please wait…</Text>}
        {!!error && (user || loading) && (
          <Text accessibilityLiveRegion="polite" style={ui.error}>
            {error}
          </Text>
        )}
        {showPartnerLink && (
          <View style={{flexGrow:1,justifyContent:"flex-end",alignItems:"flex-end"}}>
            <Pressable accessibilityRole="button" disabled={busy}
              style={{minHeight:44,flexDirection:"row",alignItems:"center",gap:6}}
              onPress={()=>{setPassword("");void enterPartner();}}>
              <Text style={{fontSize:13,fontWeight:"600",color:"#515C57"}}>Delivery partner login</Text>
              <Text style={{fontSize:20,color:"#C92E22"}}>›</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
      {!!user &&
        !bookOpen &&
        !busy &&
        ["login", "orders", "track"].includes(screen) && (
          <Tabs
            current={screen === "login" ? "Account" : "Orders"}
            go={(tab) => {
              if (tab === "Orders" && screen === "track") back();
              else go(tab);
            }}
          />
        )}
    </>
  );
}
