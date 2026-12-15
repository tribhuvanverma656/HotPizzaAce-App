import React, { createContext, useContext, useState, useEffect } from "react";
import {
  Text as NativeText,
  Pressable,
  AppState,
  Linking,
  Alert,
} from "react-native";
import * as Store from "expo-secure-store";
import { policy } from "./release-policy.mjs";
import { storeOrigin } from "./ordering.mjs";
import config from "../app.json";
const appVersion = config.expo.version;
import { updatePath } from "./update.mjs";
export function useHindi(){ return !!useContext(Lang)?.hi; }
const words = {
  "Call customer":"ग्राहक को कॉल करें",
  "Call rider":"राइडर को कॉल करें",
  "Quick update":"मैसेज भेजें",
  "Delivery help":"डिलीवरी में मदद",
  "On my way":"रास्ते में हूँ",
  "Delayed in traffic":"ट्रैफिक में देरी है",
  "I have arrived":"मैं पहुँच गया हूँ",
  "Please meet me at the entrance":"कृपया गेट पर मिलें",
  "Coming downstairs":"नीचे आ रहा हूँ",
  "Waiting at the gate":"गेट पर इंतज़ार कर रहा हूँ",
  "Please wait a minute":"एक मिनट रुकें",
  "Accept":"कॉल उठाएँ",
  "Decline":"अस्वीकार करें",
  "End call":"कॉल काटें",
  "Mute":"माइक बंद करें",
  "Unmute":"माइक चालू करें",
  "Retry GPS":"GPS फिर चालू करें",
  "Continue":"जारी रखें",
  "Use password":"पासवर्ड से लॉगिन",
  "Other sign-in options":"अन्य लॉगिन विकल्प",
  "or continue with":"या इससे जारी रखें",
  "Explore menu":"मेन्यू देखें",
  "Phone login is unavailable. Use email or Google.":"फ़ोन लॉगिन उपलब्ध नहीं है। ईमेल या Google चुनें।",
  "Enter a valid email address.":"सही ईमेल दर्ज करें।",
  "Enter a 10-digit Indian mobile number.":"10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।",
  "Your next favourite": "आज कुछ नया आज़माएँ",
  "The menu": "हमारा मेन्यू",
  "Combos & offers": "कॉम्बो और ऑफ़र",
  "Store details & delivery area": "रेस्टोरेंट और डिलीवरी क्षेत्र",
  "More to share.": "मिलकर बाँटें।",
  "More to enjoy.": "खुशियाँ बढ़ाएँ।",
  "Apply at checkout from": "न्यूनतम ऑर्डर",
  ". Save up to": "। अधिकतम बचत",
  "% off": "% छूट",
  "Explore Ace favourites": "लोकप्रिय व्यंजन देखें",
  "THE ACE ORIGINALS": "ऐस स्पेशल",
  "Made for your": "आपकी पसंद का",
  "pizza mood.": "लज़ीज़ पिज़्ज़ा।",
  "Back soon": "स्टॉक खत्म",
  "ADD  +": "जोड़ें  +",
  "CUSTOMISE  +": "बदलें  +",
  "All items": "सभी आइटम",
  "Your favourites, freshly made": "आपके पसंदीदा ताज़ा व्यंजन",
  "Back to menu": "मेन्यू पर लौटें",
  "Back to cart": "कार्ट में वापस जाएँ",
  "Your bag": "आपका कार्ट",
  "Edit item": "आइटम बदलें",
  "Good choices.": "बढ़िया पसंद।",
  "Review and checkout": "जाँचें और आगे बढ़ें",
  "Almost pizza time.": "बस एक और कदम।",
  "Every happy box.": "आपके सभी ऑर्डर।",
  "Refresh orders": "ऑर्डर रिफ्रेश करें",
  "Track order": "ऑर्डर ट्रैक करें",
  "Print / save bill": "बिल प्रिंट या सेव करें",
  "Call restaurant": "रेस्टोरेंट को कॉल करें",
  "Refresh status": "स्थिति रिफ्रेश करें",
  "Missing item": "आइटम नहीं मिला",
  Other: "अन्य",
  "Close support": "मदद बंद करें",
  "Refresh history": "इतिहास रिफ्रेश करें",
  "Refresh assignments": "डिलीवरी रिफ्रेश करें",
  "Delivery directions": "डिलीवरी का रास्ता",
  "Pickup directions": "पिकअप का रास्ता",
  "No new assignments. Finish any current trips.":
    "नई डिलीवरी नहीं मिलेगी। चालू डिलीवरी पूरी करें।",
  "Menu may be out of date. Reconnecting…":
    "मेन्यू पुराना हो सकता है। दोबारा कनेक्ट कर रहे हैं…",

  Home: "होम",
  Menu: "मेन्यू",
  Offers: "ऑफ़र",
  Orders: "ऑर्डर",
  Account: "खाता",
  Trips: "डिलीवरी",
  History: "इतिहास",
  "Delivery partner": "डिलीवरी पार्टनर",
  "Delivery partner login": "डिलीवरी पार्टनर लॉगिन",
  "Partner login": "लॉगिन करें",
  "Partner registration": "पार्टनर पंजीकरण",
  "Switch to customer app": "ग्राहक ऐप पर जाएँ",
  "Sign in to register with Barra or see your assignments.":
    "बर्रा में पंजीकरण या डिलीवरी देखने के लिए लॉगिन करें।",
  "My deliveries": "मेरी डिलीवरी",
  "Delivery history": "डिलीवरी का इतिहास",
  "My account": "मेरा खाता",
  "Log out": "लॉग आउट",
  Refresh: "रिफ्रेश करें",
  Retry: "फिर कोशिश करें",
  Back: "वापस",
  "No active deliveries assigned.": "अभी कोई डिलीवरी नहीं है।",
  "To pick up": "पिकअप बाकी",
  "On the way": "रास्ते में",
  "Ready for pickup": "पिकअप के लिए तैयार",
  Today: "आज",
  "This week · Mon–Sun": "इस हफ्ते · सोम–रवि",
  "This month": "इस महीने",
  "All time": "कुल",
  "Recent deliveries": "हाल की डिलीवरी",
  "Last 30 completed trips · India time": "पिछली 30 डिलीवरी · भारतीय समय",
  "BARRA / TODAY": "बर्रा / आज",
  "Approved delivery partner": "स्वीकृत डिलीवरी पार्टनर",
  "Verify and mark delivered": "कोड जाँचें और डिलीवरी पूरी करें",
  "Go online": "ऑनलाइन जाएँ",
  "Go offline": "ऑफ़लाइन जाएँ",
  Online: "ऑनलाइन",
  Offline: "ऑफ़लाइन",
  "Make every day delicious": "हर दिन स्वादिष्ट बनाएँ",
  "Big flavour.": "लाजवाब स्वाद।",
  "Your kind of pizza.": "आपकी पसंद का पिज़्ज़ा।",
  "Your favourites await.": "आपकी पसंद आपका इंतज़ार कर रही है।",
  "Customer login": "ग्राहक लॉगिन",
  "Sign in to save addresses and track your orders.":
    "पते सेव करने और ऑर्डर ट्रैक करने के लिए लॉगिन करें।",
  "Continue with Google": "Google से जारी रखें",
  "Continue with Apple": "Apple से जारी रखें",
  "Use email and password": "ईमेल और पासवर्ड से लॉगिन",
  Email: "ईमेल",
  Password: "पासवर्ड",
  "Sign in": "लॉगिन करें",
  "Use email code": "ईमेल कोड से लॉगिन",
  "Use mobile code": "मोबाइल कोड से लॉगिन",
  "Continue as guest": "बिना लॉगिन आगे बढ़ें",
  "Restaurant team": "रेस्टोरेंट टीम",
  "Your account": "आपका खाता",
  "Your favourites": "आपकी पसंद",
  "Saved addresses": "सेव किए गए पते",
  "My orders": "मेरे ऑर्डर",
  "My guest orders": "मेरे गेस्ट ऑर्डर",
  "Your orders": "आपके ऑर्डर",
  "Back to my orders": "मेरे ऑर्डर पर लौटें",
  "Track your order": "ऑर्डर ट्रैक करें",
  "Order progress": "ऑर्डर की स्थिति",
  "Awaiting confirmation": "पुष्टि बाकी है",
  "Order confirmed": "ऑर्डर की पुष्टि हुई",
  "In the oven": "बन रहा है",
  "Ready to go": "तैयार है",
  "Out for delivery": "डिलीवरी के लिए निकला",
  Delivered: "डिलीवर हुआ",
  "Order again": "दोबारा मँगाएँ",
  "Order bill": "ऑर्डर का बिल",
  "Rate order or get help": "रेटिंग दें या मदद लें",
  Feedback: "प्रतिक्रिया",
  "Send feedback": "प्रतिक्रिया भेजें",
  "Payment or refund": "भुगतान या रिफ़ंड",
  "Send request": "अनुरोध भेजें",
  Help: "मदद",
  Total: "कुल",
  Payment: "भुगतान",
  Checkout: "चेकआउट",
  "Choose payment": "भुगतान चुनें",
  "Place order and continue to payment": "ऑर्डर दें और भुगतान करें",
  "One order. One payment.": "एक ऑर्डर। एक भुगतान।",
  "If payment is pending, check My orders before trying again.":
    "भुगतान लंबित है तो दोबारा प्रयास से पहले मेरे ऑर्डर देखें।",
  "Please wait…": "कृपया प्रतीक्षा करें…",
  "Explore the menu": "मेन्यू देखें",
  Delivery: "डिलीवरी",
  Pickup: "पिकअप",
  Takeaway: "टेकअवे",
  Add: "जोड़ें",
  Edit: "बदलें",
  Remove: "हटाएँ",
  "Your cart": "आपका कार्ट",
  "Your cart is empty.": "आपका कार्ट खाली है।",
  "Review order": "ऑर्डर जाँचें",
  "Add to cart": "कार्ट में जोड़ें",
  "Use current location": "मौजूदा लोकेशन लें",
  "Save address": "पता सेव करें",
  "Add address": "पता जोड़ें",
  Name: "नाम",
  "Mobile number": "मोबाइल नंबर",
  Address: "पता",
  "PIN code": "पिन कोड",
  Landmark: "नज़दीकी जगह",
  "Delivery address": "डिलीवरी का पता",
  "Order summary": "ऑर्डर का विवरण",
  "Privacy policy": "गोपनीयता नीति",
  "Request account deletion": "खाता हटाने का अनुरोध",
  "Enable notifications": "सूचनाएँ चालू करें",
  "Retry menu": "मेन्यू फिर लोड करें",
  "Connection failed. Check your network and try again.":
    "इंटरनेट जाँचें और फिर कोशिश करें।",
  "Unable to load the menu. Check your connection and try again.":
    "मेन्यू लोड नहीं हुआ। इंटरनेट जाँचकर फिर कोशिश करें।",
};
const Lang = createContext(null);
export function Text({ children, ...props }) {
  const { hi } = useContext(Lang) || {};
  const tr = (s) =>
    typeof s === "string" && Object.hasOwn(words, s.trim())
      ? s.replace(s.trim(), words[s.trim()])
      : s;
  return (
    <NativeText {...props}>
      {hi
        ? Array.isArray(children)
          ? children.map(tr)
          : tr(children)
        : children}
    </NativeText>
  );
}
export function Language({ children }) {
  const [hi, set] = useState(false),
    [url, update] = useState(null);
  useEffect(() => {
    let active = true;
    Store.getItemAsync("ui.language")
      .then((v) => {
        if (active && v === "hi") set(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    let controller,
      last = 0;
    async function check() {
      // Play installations receive their updates through Google Play.
      if (process.env.EXPO_PUBLIC_DISTRIBUTION === "play") return;
      if (Date.now() - last < 3600000 || !policy.catalogMode) return;
      last = Date.now();
      controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const r = await fetch(storeOrigin + "/android-version.json", {
          signal: controller.signal,
          cache: "no-store",
        });
        if (r.ok)
          update(updatePath(await r.json(), policy.catalogMode, appVersion));
      } catch {
      } finally {
        clearTimeout(timer);
      }
    }
    check();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") check();
    });
    return () => {
      controller?.abort();
      sub.remove();
    };
  }, []);
  return (
    <Lang.Provider
      value={{
        hi,
        setLang: (v) => {
          set(v);
          Store.setItemAsync("ui.language", v ? "hi" : "en").catch(() =>
            Alert.alert("Language preference could not be saved"),
          );
        },
      }}
    >
      {url && (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            Linking.openURL(storeOrigin + url).catch(() =>
              Alert.alert("Unable to open update"),
            )
          }
          style={{ backgroundColor: "#e7f6ed", padding: 12 }}
        >
          <NativeText style={{ textAlign: "center", color: "#155335" }}>
            {hi
              ? "नया संस्करण उपलब्ध है · देखें"
              : "Update available · View release"}
          </NativeText>
        </Pressable>
      )}
      {children}
    </Lang.Provider>
  );
}
export function LanguageSwitch() {
  const { hi, setLang } = useContext(Lang);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hi ? "English" : "हिन्दी"}
      style={{ paddingHorizontal: 10, minHeight: 44, justifyContent: "center" }}
      onPress={() => {
        setLang(!hi);
      }}
    >
      <NativeText style={{ color: "#a82b20", fontSize: 15, fontWeight: "700" }}>
        {hi ? "English" : "हिन्दी"}
      </NativeText>
    </Pressable>
  );
}
