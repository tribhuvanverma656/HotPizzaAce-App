// A restored session on an explicit Account visit should stay there.
export function opensMenu(screen, user, signedInNow) {
  return Boolean(user && (screen === "entry" || (screen === "login" && signedInNow)));
}

export function offersPartnerLogin(screen, user) {
  return !user && (screen === "entry" || screen === "login");
}
