import React, { useRef, useState } from "react";
import {
  FlatList,
  Modal,
  Linking,
  Platform,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { Text } from "./Language";
import {
  servesPin,
  directionsUrl,
  pickupLocation,
  firstSelection,
  menuMatches,
  money,
  photoUrl,
  unitPrice,
} from "./ordering.mjs";
import { SafeAreaView } from "react-native-safe-area-context";
import { isCouponActive } from "./pricing.mjs";
import { menuPhotos } from "./menu-photos";
import { Brand, Tabs, Button, ui } from "./ui";

const ink = "#252620",
  muted = "#66665a",
  red = "#c63624",
  line = "#e4dfd3",
  green = "#366840";
const logo = require("../assets/logo.png");
export function DishPhoto({ image, style }) {
  const uri = photoUrl(image);
  const [failed, setFailed] = useState(null);
  const parsed = uri ? new URL(uri) : null;
  const bundled =
    parsed && (parsed.hostname === "hotpizzaace.com" || image.startsWith("/"))
      ? menuPhotos[parsed.pathname]
      : null;
  const fallback =
    !bundled &&
    (!uri ||
      failed === uri ||
      parsed?.pathname.endsWith("/photo-coming-soon.svg"));
  return (
    <Image
      accessible={false}
      resizeMode={fallback ? "contain" : "cover"}
      source={bundled || (fallback ? logo : { uri })}
      style={[s.photo, style]}
      onError={() => setFailed(uri)}
    />
  );
}
function TextAction({ children, onPress, label, disabled, style, textStyle }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      style={({ pressed }) => [
        s.action,
        style,
        (disabled || pressed) && { opacity: 0.55 },
      ]}
    >
      <Text style={[s.actionText, textStyle]}>{children}</Text>
    </Pressable>
  );
}
function BranchChooser({ branches, current, onChoose }) {
  const [visible, setVisible] = useState(false);
  const [pin, setPin] = useState("");
  if (branches.length < 2) return <Text style={s.small}>{current?.name}</Text>;
  const matches =
    pin.length === 6 ? branches.filter((b) => servesPin(b, pin)) : branches;
  return (
    <>
      <TextAction label="Change restaurant" onPress={() => setVisible(true)}>
        {current.name} ▾
      </TextAction>
      <Modal
        visible={visible}
        onRequestClose={() => setVisible(false)}
        animationType="slide"
      >
        <SafeAreaView style={ui.page}>
          <ScrollView
            contentContainerStyle={ui.body}
            keyboardShouldPersistTaps="handled"
          >
            <Button secondary onPress={() => setVisible(false)}>
              Back to menu
            </Button>
            <Text style={ui.title}>Choose a restaurant</Text>
            <TextInput
              style={ui.input}
              placeholder="Filter by delivery PIN"
              accessibilityLabel="Delivery PIN"
              keyboardType="number-pad"
              maxLength={6}
              value={pin}
              onChangeText={(v) => setPin(v.replace(/\D/g, ""))}
            />
            {!matches.length && (
              <Text style={ui.muted}>
                No delivery to this PIN. Clear it to see pickup options.
              </Text>
            )}
            {!!pin && (
              <Button secondary onPress={() => setPin("")}>
                Show all restaurants
              </Button>
            )}
            {matches.map((branch) => {
              const store = branch.settings;
              const options = [
                store.pickupEnabled && "Pickup",
                store.deliveryEnabled && "Delivery",
              ].filter(Boolean);
              const open =
                store.acceptingOrders &&
                !store.temporarilyClosed &&
                options.length > 0;
              return (
                <View key={branch.id} style={ui.card}>
                  <Text style={ui.heading}>{branch.name}</Text>
                  <Text style={ui.text}>{store.address}</Text>
                  <Text style={ui.muted}>{store.openingHours}</Text>
                  <Text style={ui.text}>
                    {open ? options.join(" · ") : "Closed for orders"}
                  </Text>
                  <Button
                    disabled={branch.id === current.id}
                    onPress={() => {
                      setVisible(false);
                      onChoose(branch);
                    }}
                  >
                    {branch.id === current.id ? "Selected" : "View menu"}
                  </Button>
                </View>
              );
            })}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

export default function Menu({
  branches,
  switchBranch,
  menu,
  cart,
  category,
  setCategory,
  search,
  setSearch,
  error,
  retry,
  adjust,
  choose,
  onCart,
  favourites,
  tab,
  go,
  preference,
  setPreference,
}) {
  const [info, setInfo] = useState(false);
  const [contactError, setContactError] = useState("");
  const settings = menu?.branch.settings;
  const list = useRef(null),
    { width } = useWindowDimensions();
  const products = menu?.products || [],
    cats = menu?.categories || [];
  const matches = menuMatches(products, category, search);
  const count = cart.reduce((n, l) => n + l.selection.quantity, 0);
  const subtotal = cart.reduce((n, l) => n + l.unit * l.selection.quantity, 0);
  const categories = [{ id: "all", name: "All items" }, ...cats];
  function filter(id) {
    setCategory(id);
    Keyboard.dismiss();
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }
  const saved = tab === "Favourites";
  const home = tab === "Home";
  const offers = tab === "Offers";
  const combos = products.filter((p) =>
    /combo|party pack|deal/i.test(
      p.name + " " + (cats.find((c) => c.id === p.categoryId)?.name || ""),
    ),
  );
  const mode = settings?.[preference + "Enabled"]
    ? preference
    : preference === "delivery"
      ? "pickup"
      : "delivery";
  const row = ({ item: p }) => {
    const disabled = !menu.open || !p.available || cart.length >= 30;
    const configurable = !!(
      p.sizes.length ||
      p.crusts.length ||
      p.toppings.length
    );
    const quantity = cart
      .filter((l) => l.selection.productId === p.id)
      .reduce((n, l) => n + l.selection.quantity, 0);
    return (
      <View style={[ui.card, { padding: 11, flexDirection: "row", gap: 14 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={"View " + p.name}
          disabled={disabled}
          onPress={() => choose(p)}
        >
          <DishPhoto
            image={p.image}
            style={{
              width: width < 360 ? 82 : 104,
              height: 116,
              borderRadius: 11,
            }}
          />
        </Pressable>
        <View style={{ flex: 1, gap: 5 }}>
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            onPress={() => choose(p)}
          >
            <Text style={s.dishName}>{p.name}</Text>
            {!!p.description && (
              <Text numberOfLines={2} style={s.description}>
                {p.description}
              </Text>
            )}
          </Pressable>
          <Text style={{ color: ink, fontWeight: "700" }}>
            {p.sizes.length ? "From " : ""}
            {money(unitPrice(p, firstSelection(p)))}
          </Text>
          <View style={ui.row}>
            {(!quantity || configurable) && (
              <TextAction
                disabled={disabled}
                onPress={() => (configurable ? choose(p) : adjust(p, 1))}
                textStyle={{ color: red, fontSize: 12 }}
              >
                {!p.available
                  ? "Back soon"
                  : configurable
                    ? "CUSTOMISE  +"
                    : "ADD  +"}
              </TextAction>
            )}
            {!!quantity && (
              <View style={s.stepper}>
                <TextAction
                  label={"Remove one " + p.name}
                  onPress={() => adjust(p, -1)}
                  style={s.step}
                >
                  −
                </TextAction>
                <Text style={s.actionText}>{quantity}</Text>
                <TextAction
                  label={"Add one " + p.name}
                  disabled={!menu.open || !p.available}
                  onPress={() => adjust(p, 1)}
                  style={s.step}
                >
                  +
                </TextAction>
              </View>
            )}
          </View>
        </View>
      </View>
    );
  };
  return (
    <View style={s.page}>
      <View style={{ padding: 18, paddingBottom: 10 }}>
        <Brand
          title={
            saved
              ? "Your favourites"
              : home
                ? "Your next favourite"
                : offers
                  ? "Combos & offers"
                  : "The menu"
          }
        >
          <BranchChooser
            branches={branches}
            current={menu?.branch}
            onChoose={switchBranch}
          />
        </Brand>
      </View>
      {tab === "Menu" && (
        <View style={s.search}>
          <View accessible={false} style={s.lens}>
            <View style={s.handle} />
          </View>
          <TextInput
            style={s.input}
            accessibilityLabel="Search menu"
            value={search}
            onChangeText={(value) => {
              setSearch(value);
              list.current?.scrollToOffset({ offset: 0, animated: false });
            }}
            placeholder="Find a pizza, side or drink…"
            placeholderTextColor={muted}
          />
          {!!search && (
            <TextAction label="Clear search" onPress={() => setSearch("")}>
              Clear
            </TextAction>
          )}
        </View>
      )}
      {error && menu && (
        <Text style={[ui.error, { paddingHorizontal: 16 }]}>{error}</Text>
      )}
      {error && !menu ? (
        <View style={s.message}>
          <Text style={ui.error}>{error}</Text>
          <Button onPress={retry}>Retry menu</Button>
        </View>
      ) : !menu ? (
        <Text style={[ui.muted, s.message]}>Loading menu…</Text>
      ) : (
        <>
          {!menu.open && (
            <Text style={[ui.error, { paddingHorizontal: 16 }]}>
              {menu.branch.name} is currently closed for orders.
            </Text>
          )}
          <FlatList
            key={tab}
            ref={list}
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: 18, paddingTop: 8, gap: 14 }}
            data={
              saved
                ? products.filter((p) => favourites.includes(p.id))
                : offers
                  ? combos
                  : matches
            }
            keyExtractor={(p) => p.id}
            renderItem={row}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <View style={{ gap: 16 }}>
                {home && (
                  <>
                    <View
                      style={[
                        ui.card,
                        { backgroundColor: "#F7F6F2", padding: 13 },
                      ]}
                    >
                      <View style={ui.row}>
                        {["delivery", "pickup"]
                          .filter((f) => settings[f + "Enabled"])
                          .map((f) => (
                            <Button
                              key={f}
                              selected={mode === f}
                              onPress={() => setPreference(f)}
                            >
                              {f === "delivery" ? "Delivery" : "Takeaway"}
                            </Button>
                          ))}
                      </View>
                      <TextAction onPress={() => setInfo(true)}>
                        {menu.branch.name} · Store details ↓
                      </TextAction>
                    </View>
                    <View
                      style={{
                        padding: 15,
                        gap: 12,
                        backgroundColor: "#172B22",
                        borderRadius: 16,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 11,
                          color: "#FFDB70",
                          fontWeight: "700",
                        }}
                      >
                        THE ACE ORIGINALS
                      </Text>
                      <Text
                        style={[ui.title, { color: "white", fontSize: 29 }]}
                      >
                        Made for your{"\n"}pizza mood.
                      </Text>
                      <Image
                        accessible={false}
                        source={require("../assets/menu/ace_paneer_vegi.jpg")}
                        style={{
                          width: "100%",
                          height: 178,
                          borderRadius: 12,
                        }}
                      />
                      <Button onPress={() => go("Menu")}>
                        Explore Ace favourites
                      </Button>
                    </View>
                  </>
                )}
                {saved ? (
                  <Text style={ui.title}>The usual? We’ve got you.</Text>
                ) : offers ? (
                  <>
                    <Text style={ui.title}>
                      More to share.{"\n"}More to enjoy.
                    </Text>
                    {isCouponActive(settings) && (
                      <View style={[ui.card, { backgroundColor: "#E7F3E9" }]}>
                        <Text selectable style={ui.heading}>
                          {settings.couponCode} · {settings.couponPercent}% off
                        </Text>
                        <Text style={ui.muted}>
                          Apply at checkout from {money(settings.couponMinimum)}
                          . Save up to {money(settings.couponMaximum)}.
                        </Text>
                      </View>
                    )}
                    <Button secondary onPress={() => setInfo(true)}>
                      Store details & delivery area
                    </Button>
                  </>
                ) : (
                  <>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 10 }}
                    >
                      {categories.map((c) => (
                        <Button
                          key={c.id}
                          selected={category === c.id}
                          onPress={() => filter(c.id)}
                        >
                          {c.name}
                        </Button>
                      ))}
                    </ScrollView>
                    <Text style={ui.heading}>
                      {home
                        ? "Your favourites, freshly made"
                        : search.trim()
                          ? "Picks for “" + search.trim() + "”"
                          : categories.find((c) => c.id === category)?.name}
                    </Text>
                  </>
                )}
              </View>
            }
            ListEmptyComponent={
              saved ? (
                <View style={ui.card}>
                  <Text style={ui.muted}>No saved items on this menu yet.</Text>
                  <Button onPress={() => go("Menu")}>Explore the menu</Button>
                </View>
              ) : offers ? (
                <Button secondary onPress={() => go("Menu")}>
                  Browse full menu
                </Button>
              ) : (
                <View style={s.message}>
                  <Text style={s.dishName}>No dishes found</Text>
                  <TextAction
                    onPress={() => {
                      filter("all");
                      setSearch("");
                    }}
                  >
                    Reset filters
                  </TextAction>
                </View>
              )
            }
          />
        </>
      )}
      {info && settings && (
        <Modal
          visible
          animationType="slide"
          onRequestClose={() => setInfo(false)}
        >
          <SafeAreaView style={ui.page}>
            <ScrollView contentContainerStyle={ui.body}>
              <Button secondary onPress={() => setInfo(false)}>
                Back to menu
              </Button>
              <Text style={ui.title}>{menu.branch.name}</Text>
              <Text style={ui.text}>{settings.address}</Text>
              <Button
                secondary
                onPress={() =>
                  Linking.openURL(
                    directionsUrl(
                      pickupLocation(settings.address),
                      Platform.OS,
                    ),
                  ).catch(() => setContactError("Unable to open directions."))
                }
              >
                Get directions
              </Button>
              {!!settings.openingHours && (
                <Text style={ui.muted}>{settings.openingHours}</Text>
              )}
              <Text style={ui.heading}>Offers</Text>
              {isCouponActive(settings) ? (
                <View style={ui.card}>
                  <Text style={ui.heading}>
                    {settings.couponCode} · {settings.couponPercent}% off
                  </Text>
                  <Text style={ui.text}>
                    Apply at checkout on items worth{" "}
                    {money(settings.couponMinimum)} or more. Maximum discount{" "}
                    {money(settings.couponMaximum)}.
                  </Text>
                </View>
              ) : (
                <Text style={ui.muted}>No coupon available right now.</Text>
              )}
              {settings.deliveryEnabled && (
                <View style={ui.card}>
                  <Text style={ui.heading}>Home delivery</Text>
                  <Text style={ui.text}>
                    Minimum order · {money(settings.minimumOrder)}
                  </Text>
                  <Text style={ui.text}>
                    Delivery fee · {money(settings.deliveryFee)}
                  </Text>
                  {settings.freeDeliveryThreshold != null && (
                    <Text style={ui.text}>
                      Free delivery on items worth{" "}
                      {money(settings.freeDeliveryThreshold)} or more.
                    </Text>
                  )}
                  {!!settings.servicePostalCodes?.length && (
                    <Text style={ui.muted}>
                      Delivery PIN codes ·{" "}
                      {settings.servicePostalCodes.join(", ")}
                    </Text>
                  )}
                </View>
              )}
              {settings.phone && (
                <Button
                  onPress={() =>
                    Linking.openURL(
                      "tel:" + settings.phone.replace(/[^+0-9]/g, ""),
                    ).catch(() => setContactError("Call " + settings.phone))
                  }
                >
                  Call restaurant
                </Button>
              )}
              {!!contactError && (
                <Text selectable style={ui.text}>
                  {contactError}
                </Text>
              )}
            </ScrollView>
          </SafeAreaView>
        </Modal>
      )}
      {!!count && (
        <Pressable accessibilityRole="button" onPress={onCart} style={s.cart}>
          <Text style={s.cartText}>
            {count} {count === 1 ? "item" : "items"} · {money(subtotal)}
          </Text>
          <Text style={s.cartText}>View bag →</Text>
        </Pressable>
      )}
      <Tabs current={saved ? "Account" : tab} go={go} />
    </View>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#ffffff" },
  small: { fontSize: 12, color: muted },
  search: {
    borderRadius: 12,
    borderColor: line,
    borderWidth: 1,
    backgroundColor: "white",
    marginHorizontal: 14,
    marginBottom: 10,
    paddingHorizontal: 12,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  handle: {
    position: "absolute",
    width: 7,
    height: 2,
    backgroundColor: muted,
    top: 10,
    left: 8,
    transform: [{ rotate: "45deg" }],
  },
  lens: {
    width: 14,
    height: 14,
    borderWidth: 2,
    borderColor: muted,
    borderRadius: 7,
  },
  input: { flex: 1, color: ink, fontSize: 15, minHeight: 44 },
  photo: { backgroundColor: "#f2eee4", borderRadius: 7 },
  dishName: { fontSize: 16, fontWeight: "700", color: ink },
  description: { fontSize: 12, lineHeight: 17, color: muted },
  action: {
    minHeight: 44,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  actionText: { fontSize: 13, fontWeight: "700", color: ink },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff3e9",
    borderRadius: 9,
  },
  step: { minWidth: 36 },
  message: { padding: 16, gap: 9 },
  cart: {
    margin: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: red,
    borderRadius: 12,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  cartText: { fontWeight: "800", fontSize: 15, color: "white" },
});
