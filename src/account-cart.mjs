// A cart contains selections only. Keep checkout prices and credentials out of it.
export function selections(lines) {
  return lines.map(({ id, productId, sizeId, crustId, toppingIds, quantity, notes }) => ({
    id,
    productId,
    ...(sizeId ? { sizeId } : {}),
    ...(crustId ? { crustId } : {}),
    toppingIds: [...toppingIds],
    quantity,
    notes: notes || '',
  }));
}
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Replay only the lines changed locally over the newest snapshot. An old poll
// must never put a deleted line back or discard additions from another device.
export function rebase(base, local, remote) {
  const before = new Map(base.map((x) => [x.id, x]));
  const after = new Map(local.map((x) => [x.id, x]));
  const result = new Map(remote.map((x) => [x.id, x]));
  for (const id of before.keys()) if (!after.has(id)) result.delete(id);
  for (const line of local) if (!equal(before.get(line.id), line)) result.set(line.id, line);
  return [...result.values()];
}

export function cartSession({ read, apply, request, visible, onError }) {
  let closed = false,
    busy = false,
    revision = null,
    base = [],
    again = false;
  async function sync() {
    if (closed) return;
    if (busy) {
      again = true;
      return;
    }
    const local = selections(read());
    const writing = revision !== null && !equal(local, base);
    if (!writing && !visible()) return;
    busy = true;
    try {
      const reply = await request(revision, writing ? local : null);
      if (closed || (!writing && !visible())) return;
      if (!Number.isSafeInteger(reply?.revision) || !Array.isArray(reply.items))
        throw Error('Invalid cart');
      const remote = selections(reply.items);
      const current = selections(read());
      const next = rebase(reply.applied ? local : base, current, remote);
      revision = reply.revision;
      base = remote;
      if (!equal(current, next)) apply(next);
      if (!equal(next, remote)) again = true;
      onError(false);
    } catch {
      if (!closed) onError(true);
      again = false;
    } finally {
      busy = false;
      if (again && !closed) {
        again = false;
        void sync();
      }
    }
  }
  const timer = setInterval(sync, 5000);
  void sync();
  return {
    sync,
    close() {
      closed = true;
      clearInterval(timer);
    },
  };
}
