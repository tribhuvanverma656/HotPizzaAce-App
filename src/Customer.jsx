import { useAccountCart } from "./useAccountCart";
import { policy } from "./release-policy.mjs";
import { reorderLines } from "./journey.mjs";
import * as Store from "expo-secure-store";
import { restoreCustomer } from "./customer-api";
import React, { useEffect, useState } from "react";
import {
  Alert,
  BackHandler,
  AppState,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { Text } from "./Language";
import Menu, { DishPhoto } from "./Menu";
import CustomerFlow from "./CustomerFlow";
import { randomUUID } from "expo-crypto";
import {
  BARRA,
  branchMenu,
  reviewCart,
  firstSelection,
  money,
  storeOrigin,
  unitPrice,
} from "./ordering.mjs";
import { Brand, Button, ui } from "./ui";

function Options({ label, options, selected, onChoose }) {
  if (!options.length) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text style={ui.muted}>{label}</Text>
      <View style={ui.row}>
        {options.map((o) => (
          <Button
            key={o.id}
            selected={selected.includes(o.id)}
            secondary={!selected.includes(o.id)}
            onPress={() => onChoose(o.id)}
          >
            {o.name}
          </Button>
        ))}
      </View>
    </View>
  );
}
export default function Customer({ enterPartner }) {
  const [favourites, setFavourites] = useState([]);
  const [reading, setReading] = useState(false);
  useEffect(() => {
    let active = true;
    if (!product) return;
    setReading(true);
    restoreCustomer()
      .then((session) =>
        session?.user ? Store.getItemAsync("picks." + session.user.id) : null,
      )
      .then((raw) => {
        if (active) setFavourites(JSON.parse(raw || "[]"));
      })
      .catch(() => {
        if (active) setFavourites([]);
      })
      .finally(() => {
        if (active) setReading(false);
      });
    return () => {
      active = false;
    };
  }, [product]);
  const [saving, setSaving] = useState(false);
  async function savedPicks(productId) {
    if (saving) return;
    setSaving(true);
    try {
      const session = await restoreCustomer();
      if (!session?.user) {
        Alert.alert("Sign in to save favourites", "Open Account to sign in.");
        return;
      }
      const key = "picks." + session.user.id;
      const ids = JSON.parse((await Store.getItemAsync(key)) || "[]");
      if (!productId) {
        setFavourites(ids);
        navigate("Favourites");
        return;
      }
      const remove = ids.includes(productId);
      const next = remove
        ? ids.filter((id) => id !== productId)
        : [...ids, productId];
      await Store.setItemAsync(key, JSON.stringify(next));
      setFavourites(next);
      Alert.alert(remove ? "Removed from favourites" : "Saved to favourites");
    } catch {
      Alert.alert("Unable to access favourites", "Try again in a moment.");
    } finally {
      setSaving(false);
    }
  }
  const [tab, setTab] = useState("Home");
  const [preference, setPreference] = useState("delivery");
  function navigate(next) {
    setShowCart(false);
    if (next === "Account" || next === "Orders") {
      setFlow(next === "Account" ? "login" : "orders");
      return;
    }
    setFlow(null);
    setCategory("all");
    setSearch("");
    setTab(next);
  }
  const [catalog, setCatalog] = useState(null),
    [menu, setMenu] = useState(null),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  const [checking, setChecking] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [product, setProduct] = useState(null),
    [item, setItem] = useState(null),
    [cart, setCart] = useState([]);
  const [cartOwner, setCartOwner] = useState(null);
  const [showCart, setShowCart] = useState(false),
    [flow, setFlow] = useState("entry"),
    [category, setCategory] = useState("all"),
    [search, setSearch] = useState("");
  const syncOffline = useAccountCart(cartOwner, menu, cart, setCart, checking || flow === "checkout" || !!product);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 20000);
    async function load() {
      setError("");
      try {
        const res = await fetch(storeOrigin + "/api/commerce/catalog", {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error();
        const data = await res.json();
        const preferred =
          data.branches.find((b) => b.id === BARRA) ?? data.branches[0];
        if (!policy.catalogMode || data.mode !== policy.catalogMode)
          throw new Error();
        const result = branchMenu(data, preferred.id);
        if (active) {
          setCatalog(data);
          setMenu(result);
        }
      } catch {
        if (active)
          setError(
            "Unable to load the menu. Check your connection and try again.",
          );
      } finally {
        clearTimeout(timer);
      }
    }
    load();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [retry]);
  useEffect(() => {
    if (flow) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (checking) return true;
      if (product) setProduct(null);
      else if (showCart) setShowCart(false);
      else if (tab !== "Home") navigate("Home");
      else return false;
      return true;
    });
    return () => back.remove();
  }, [product, showCart, flow, checking, tab]);
  useEffect(() => {
    const branchId = menu?.branch.id;
    if (!branchId || checking || flow) return;
    let active = true,
      controller;
    async function sync() {
      if (!active || controller || AppState.currentState !== "active") return;
      controller = new AbortController();
      const timer = setTimeout(() => controller?.abort(), 12000);
      try {
        const res = await fetch(storeOrigin + "/api/commerce/catalog", {
          signal: controller.signal,
          headers: { "Cache-Control": "no-cache" },
        });
        if (!res.ok) throw Error();
        const data = await res.json();
        if (!active) return;
        if (data.mode !== policy.catalogMode) throw Error();
        const fresh = branchMenu(data, branchId);
        setError("");
        setCatalog(data);
        setMenu(fresh);
        if (
          category !== "all" &&
          !fresh.categories.some((c) => c.id === category)
        )
          setCategory("all");
        if (
          product &&
          JSON.stringify(fresh.products.find((p) => p.id === product.id)) !==
            JSON.stringify(product)
        ) {
          setProduct(null);
          Alert.alert(
            "Menu updated",
            "Please check the latest options and price.",
          );
        }
      } catch {
        if (active) setError("Menu may be out of date. Reconnecting…");
      } finally {
        clearTimeout(timer);
        controller = null;
      }
    }
    const sub = AppState.addEventListener("change", (v) => {
      if (v === "active") void sync();
    });
    const timer = setInterval(sync, 30000);
    return () => {
      active = false;
      controller?.abort();
      clearInterval(timer);
      sub.remove();
    };
  }, [menu?.branch.id, flow, checking, category, product]);
  if (flow)
    return (
      <CustomerFlow
        enterPartner={enterPartner}
        key={flow}
        onReorder={(o) => {
          if (!menu || o.branchId !== menu.branch.id)
            throw Error("Select the original restaurant before reordering.");
          const lines = reviewCart(
            reorderLines(o.items, menu.products, randomUUID),
            menu.products,
          );
          if (lines.some((l) => l.issue))
            throw Error("Some items changed. Choose them again from the menu.");
          const add = () => {
            if (
              ["pickup", "delivery"].includes(o.fulfillment) &&
              menu.branch.settings?.[o.fulfillment + "Enabled"]
            )
              setPreference(o.fulfillment);
            setCart(lines);
            setReviewError("");
            setFlow(null);
            setShowCart(true);
          };
          if (cart.length)
            Alert.alert(
              "Replace your bag?",
              "Review current prices before checkout.",
              [{ text: "Keep bag" }, { text: "Replace", onPress: add }],
            );
          else add();
        }}
        onIdentity={(id) => {
          if (cartOwner && id !== cartOwner) {
            setCart([]);
            setShowCart(false);
          }
          setCartOwner(id);
        }}
        onLogout={() => {
          setCartOwner(null);
          setCart([]);
          setShowCart(false);
          setFavourites([]);
          setTab("Home");
          setSearch("");
          setCategory("all");
        }}
        onFavourites={() => savedPicks()}
        initial={flow}
        go={navigate}
        preference={preference}
        setPreference={setPreference}
        menu={menu}
        cart={cart}
        onBack={() => setFlow(null)}
        onPlaced={() => {
          setCart([]);
          setShowCart(false);
        }}
      />
    );
  const banner = error || syncOffline ? (
    <Text accessibilityLiveRegion="polite" style={ui.error}>
      {error || "Cart sync interrupted. Retrying automatically."}
    </Text>
  ) : null;
  if (product && item)
    return (
      <ScrollView contentContainerStyle={ui.body}>
        <Brand title="Make it yours" />
        <Button secondary onPress={() => setProduct(null)}>
          {showCart ? "Back to cart" : "Back to menu"}
        </Button>
        <DishPhoto
          image={product.image}
          style={{ width: "100%", height: 175, borderRadius: 14 }}
        />
        <Text style={ui.title}>{product.name}</Text>
        <Text style={ui.text}>{product.description}</Text>
        <Button
          secondary
          onPress={() =>
            Alert.alert(
              "Ingredients & allergens",
              (product.description || product.name) +
                "\n\nFood is prepared in a shared kitchen. Ask the restaurant about ingredients and allergens before ordering.",
            )
          }
        >
          Ingredients &amp; allergens
        </Button>
        <Button
          secondary
          disabled={saving || reading}
          onPress={() => savedPicks(product.id)}
        >
          {favourites.includes(product.id)
            ? "Remove from favourites"
            : "♡  Save to favourites"}
        </Button>
        <Options
          label="Size"
          options={product.sizes.map((o) => ({
            ...o,
            name: o.name + " · " + money(o.price),
          }))}
          selected={[item.sizeId]}
          onChoose={(sizeId) => setItem({ ...item, sizeId })}
        />
        <Options
          label="Crust"
          options={product.crusts.map((o) => ({
            ...o,
            name:
              o.name +
              " · " +
              ((o.sizePrices?.[item.sizeId] ?? o.price)
                ? "+" + money(o.sizePrices?.[item.sizeId] ?? o.price)
                : "Included"),
          }))}
          selected={[item.crustId]}
          onChoose={(crustId) => setItem({ ...item, crustId })}
        />
        <Options
          label="Toppings"
          options={product.toppings.map((o) => ({
            ...o,
            name:
              o.name + " · +" + money(o.sizePrices?.[item.sizeId] ?? o.price),
          }))}
          selected={item.toppingIds}
          onChoose={(id) =>
            setItem({
              ...item,
              toppingIds: item.toppingIds.includes(id)
                ? item.toppingIds.filter((t) => t !== id)
                : [...item.toppingIds, id],
            })
          }
        />
        <TextInput
          accessibilityLabel="Kitchen notes"
          placeholder="Kitchen notes (optional)"
          maxLength={300}
          style={ui.input}
          value={item.notes}
          onChangeText={(notes) => setItem({ ...item, notes })}
        />
        <View style={ui.row}>
          <Button
            secondary
            disabled={item.quantity === 1}
            accessibilityLabel="Decrease quantity"
            onPress={() => setItem({ ...item, quantity: item.quantity - 1 })}
          >
            −
          </Button>
          <Text style={ui.heading}>{item.quantity}</Text>
          <Button
            secondary
            disabled={item.quantity === 20}
            accessibilityLabel="Increase quantity"
            onPress={() => setItem({ ...item, quantity: item.quantity + 1 })}
          >
            +
          </Button>
        </View>
        <Button
          disabled={
            !menu?.open || !product.available || (!item.id && cart.length >= 30)
          }
          onPress={() => {
            const selection = { ...item, id: item.id || randomUUID() };
            const line = {
              selection,
              name: product.name,
              unit: unitPrice(product, selection),
            };
            setCart((previous) =>
              item.id
                ? previous.map((old) =>
                    old.selection.id === item.id ? line : old,
                  )
                : [...previous, line],
            );
            setProduct(null);
          }}
        >
          {item.id ? "Update cart" : "Add to cart"} ·{" "}
          {money(item.quantity * unitPrice(product, item))}
        </Button>
      </ScrollView>
    );
  function changeLineQuantity(id, delta) {
    setCart((lines) =>
      lines.map((line) => {
        if (line.selection.id !== id) return line;
        const quantity = Math.min(
          20,
          Math.max(1, line.selection.quantity + delta),
        );
        return { ...line, selection: { ...line.selection, quantity } };
      }),
    );
  }
  async function review() {
    if (checking) return;
    setChecking(true);
    setReviewError("");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(storeOrigin + "/api/commerce/catalog", {
        signal: controller.signal,
        headers: { "Cache-Control": "no-cache" },
      });
      if (!response.ok) throw new Error();
      const latest = await response.json();
      if (!policy.catalogMode || latest.mode !== policy.catalogMode)
        throw new Error();
      const next = branchMenu(latest, menu.branch.id);
      const checked = reviewCart(cart, next.products);
      setCatalog(latest);
      setMenu(next);
      setCart(checked);
      if (!next.open)
        setReviewError("This restaurant is currently closed. Try again later.");
      else if (!checked.some((line) => line.issue || line.notice))
        setFlow("checkout");
    } catch {
      setReviewError(
        "Unable to check this restaurant’s menu. Please try again.",
      );
    } finally {
      clearTimeout(timer);
      setChecking(false);
    }
  }
  if (checking)
    return (
      <View style={ui.body}>
        <Text style={ui.text}>Checking prices and availability…</Text>
      </View>
    );
  if (showCart)
    return (
      <ScrollView contentContainerStyle={ui.body}>
        <Button secondary onPress={() => setShowCart(false)}>
          Back to menu
        </Button>
        <Brand title="Your bag" />
        <Text style={ui.title}>Good choices.</Text>
        <Text style={ui.muted}>{menu.branch.name}</Text>
        {cart.map((line) => {
          const selected = line.selection;
          const dish = menu?.products.find((p) => p.id === selected.productId);
          const options = dish
            ? [
                dish.sizes.find((v) => v.id === selected.sizeId),
                dish.crusts.find((v) => v.id === selected.crustId),
                ...dish.toppings.filter((v) =>
                  selected.toppingIds.includes(v.id),
                ),
              ]
                .filter(Boolean)
                .map((v) => v.name)
            : [];
          return (
            <View style={ui.card} key={selected.id}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 14 }}
              >
                {!!dish && (
                  <DishPhoto
                    image={dish.image}
                    style={{ width: 80, height: 85, borderRadius: 10 }}
                  />
                )}
                <Text style={[ui.heading, { flex: 1 }]}>{line.name}</Text>
              </View>
              {!!line.issue && <Text style={ui.error}>{line.issue}</Text>}
              {!!line.notice && <Text style={ui.muted}>{line.notice}</Text>}
              {dish?.available && (
                <Button
                  secondary
                  onPress={() => {
                    setItem(
                      line.issue
                        ? {
                            ...firstSelection(dish),
                            id: selected.id,
                            quantity: selected.quantity,
                            notes: selected.notes,
                          }
                        : { ...selected },
                    );
                    setProduct(dish);
                  }}
                >
                  Edit item
                </Button>
              )}
              {!!options.length && (
                <Text style={ui.muted}>{options.join(" · ")}</Text>
              )}
              {!!selected.notes && (
                <Text style={ui.muted}>{selected.notes}</Text>
              )}
              <View style={ui.row}>
                <Button
                  secondary
                  disabled={selected.quantity <= 1}
                  accessibilityLabel={"Decrease " + line.name + " quantity"}
                  onPress={() => changeLineQuantity(selected.id, -1)}
                >
                  −
                </Button>
                <Text style={ui.heading}>{selected.quantity}</Text>
                <Button
                  secondary
                  disabled={selected.quantity >= 20}
                  accessibilityLabel={"Increase " + line.name + " quantity"}
                  onPress={() => changeLineQuantity(selected.id, 1)}
                >
                  +
                </Button>
              </View>
              <Text style={ui.text}>
                {money(line.unit * line.selection.quantity)}
              </Text>
              <Button
                secondary
                onPress={() =>
                  setCart((lines) =>
                    lines.filter((l) => l.selection.id !== selected.id),
                  )
                }
              >
                Remove
              </Button>
            </View>
          );
        })}
        {!cart.length && <Text style={ui.muted}>Your cart is empty.</Text>}
        {banner}
        {!!reviewError && <Text style={ui.error}>{reviewError}</Text>}
        <Button disabled={!cart.length} onPress={review}>
          Review and checkout
        </Button>
        <Text style={ui.muted}>
          Confirm your address, payment and final total at Hot Pizza Ace
          checkout.
        </Text>
      </ScrollView>
    );
  function switchBranch(branch) {
    if (branch.id === menu.branch.id) return;
    const change = () => {
      setReviewError("");
      setMenu(branchMenu(catalog, branch.id));
      setCart([]);
      setCategory("all");
      setSearch("");
    };
    if (!cart.length) return change();
    Alert.alert(
      "Switch to " + branch.name + "?",
      "Switching restaurants will clear your cart. Prices and availability can differ.",
      [
        { text: "Keep cart", style: "cancel" },
        { text: "Clear and switch", style: "destructive", onPress: change },
      ],
    );
  }
  function choose(p) {
    setItem(firstSelection(p));
    setProduct(p);
  }
  function adjust(p, delta) {
    if (!menu?.open || !p.available) return;
    const idx = cart.map((l) => l.selection.productId).lastIndexOf(p.id);
    if (
      idx < 0 &&
      delta > 0 &&
      (p.sizes.length || p.crusts.length || p.toppings.length)
    ) {
      choose(p);
      return;
    }
    if (idx < 0 && delta > 0 && cart.length < 30) {
      const selection = { ...firstSelection(p), id: randomUUID() };
      setCart([
        ...cart,
        { selection, unit: unitPrice(p, selection), name: p.name },
      ]);
      return;
    }
    if (idx < 0) return;
    const old = cart[idx],
      quantity = old.selection.quantity + delta;
    if (quantity > 20) return;
    setCart(
      quantity === 0
        ? cart.filter((_, i) => i !== idx)
        : cart.map((l, i) =>
            i === idx
              ? { ...old, selection: { ...old.selection, quantity } }
              : l,
          ),
    );
  }
  return (
    <Menu
      key={menu?.branch.id}
      branches={catalog?.branches || []}
      switchBranch={switchBranch}
      menu={menu}
      error={error}
      retry={() => setRetry((n) => n + 1)}
      cart={cart}
      category={category}
      setCategory={setCategory}
      search={search}
      setSearch={setSearch}
      choose={choose}
      adjust={adjust}
      favourites={favourites}
      tab={tab}
      go={navigate}
      preference={preference}
      setPreference={setPreference}
      onCart={() => setShowCart(true)}
    />
  );
}
