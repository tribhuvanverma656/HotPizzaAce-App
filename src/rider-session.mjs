// One secure entry keeps the role and rotating refresh token in sync.
// No entry = customer. "login" keeps the rider sign-in screen selected.
export const riderKey = "delivery.partner.v1";
let pending = Promise.resolve();
export function persistPartner(store, value) {
  const save = () =>
    value === null
      ? store.deleteItemAsync(riderKey)
      : store.setItemAsync(riderKey, value);
  pending = pending.then(save, save);
  return pending;
}
