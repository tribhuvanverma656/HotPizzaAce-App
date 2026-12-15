import {useRef, useLayoutEffect, useState} from "react";
import {AppState} from "react-native";
import {cartSession} from "./account-cart.mjs";
import {syncAccountCart} from "./customer-api";
import {reviewCart, unitPrice} from "./ordering.mjs";

export function useAccountCart(owner, menu, cart, setCart, paused) {
  const [offline, setOffline] = useState(false);
  const state = useRef(null);
  const session = useRef(null);
  const branch = menu?.branch.id;
  useLayoutEffect(() => {
    state.current = {menu, cart, paused};
  });
  useLayoutEffect(() => {
    if (!owner || !branch) return;
    const visible = () => !state.current.paused && AppState.currentState === "active";
    const client = cartSession({
      read: () => state.current.cart.map(line => line.selection),
      apply(items) {
        const products = state.current.menu.products;
        const lines = items.map(selection => {
          const product = products.find(p => p.id === selection.productId);
          return {
            selection,
            name: product?.name || "Item no longer on the menu",
            unit: product ? unitPrice(product, selection) : 0,
          };
        });
        const next = reviewCart(lines, products);
        state.current.cart = next;
        setCart(next);
      },
      visible,
      request: (revision,items) => syncAccountCart(owner,branch,revision,items),
      onError: setOffline,
    });
    session.current = client;
    const sub = AppState.addEventListener("change",s => {
      if (s === "active") void client.sync();
    });
    return () => {
      sub.remove();
      client.close();
      session.current = null;
    };
  }, [owner,branch,setCart]);
  useLayoutEffect(() => {
    void session.current?.sync();
  }, [cart,paused]);
  return !!owner && offline;
}
