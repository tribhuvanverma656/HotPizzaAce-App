import React, { useEffect, useState } from "react";
import {  TextInput, View, Image, Switch } from "react-native";
import {Text} from "./Language";
import * as Picker from "expo-image-picker";
import { riderRequest } from "./rider-api";
import { Button, ui } from "./ui";

const basic = {
  photo: "Profile photo",
  id: "Masked Aadhaar or voter ID",
  pan: "PAN card",
  bank: "Bank proof · cancelled cheque or passbook",
};
const motor = {
  ...basic,
  licence: "Driving licence",
  rc: "Registration certificate",
  insurance: "Vehicle insurance",
};
const messages = {
  pending: "Submitted for owner review. Check back for approval.",
  rejected:
    "Request declined. Ask the restaurant to reopen it before submitting again.",
  inactive: "This account is inactive. Contact the restaurant.",
  active: "Approved. Check approval to open deliveries.",
};

export function RiderApplication({ token, refresh, busy }) {
  const [status, setStatus] = useState(null),
    [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [vehicle, setVehicle] = useState("motorbike"),
    [docs, setDocs] = useState({}),
    [consent, setConsent] = useState(false),
    [error, setError] = useState(""),
    [working, setWorking] = useState(false),
    [revision, retry] = useState(0);
  const fields = vehicle === "cycle" ? basic : motor;
  const locked = busy || working;
  useEffect(() => {
    let live = true;
    riderRequest("/rest/v1/rpc/hpa_rider_application_status", token, {})
      .then((value) => {
        if (live) setStatus(value);
      })
      .catch(() => {
        if (live) setError("Cannot check application. Try again.");
      });
    return () => {
      live = false;
    };
  }, [token, revision]);
  async function choose(key) {
    setWorking(true);
    setError("");
    try {
      const selection = await Picker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        base64: true,
        quality: 0.4,
      });
      if (selection.canceled) return;
      const data = selection.assets[0]?.base64;
      if (!data?.startsWith("/9j/") || data.length > 420000)
        return setError(
          "Choose a smaller JPEG photo (up to 300 KB after compression).",
        );
      setDocs((old) => ({ ...old, [key]: data }));
    } catch {
      setError("Unable to open photos. Check photo access and try again.");
    } finally {
      setWorking(false);
    }
  }
  async function submit() {
    setWorking(true);
    setError("");
    try {
      const accepted = await riderRequest(
        "/rest/v1/rpc/hpa_submit_rider",
        token,
        {
          p_name: name.trim(),
          p_phone: phone,
          p_vehicle: vehicle,
          p_docs: Object.fromEntries(
            Object.keys(fields).map((k) => [k, docs[k]]),
          ),
          p_consent: consent,
        },
      );
      if (accepted) {
        setDocs({});
        setStatus("pending");
      } else
        setError(
          "Check your confirmed email, details and photos, then check approval.",
        );
    } catch {
      setError("Submission not confirmed. Check approval before trying again.");
    } finally {
      setWorking(false);
    }
  }
  return (
    <View style={ui.card}>
      <Text style={ui.text}>Barra · Delivery partner</Text>
      {status === "draft" ? (
        <>
          <Text style={ui.text}>
            Staging only. Use dummy details and sample images. Never upload real
            ID or bank documents here.
          </Text>
          <TextInput
            style={ui.input}
            accessibilityLabel="Full name"
            placeholder="Full name"
            value={name}
            onChangeText={setName}
            maxLength={80}
          />
          <TextInput
            style={ui.input}
            accessibilityLabel="Mobile number"
            placeholder="10-digit mobile number"
            keyboardType="phone-pad"
            maxLength={10}
            value={phone}
            onChangeText={setPhone}
          />
          {["motorbike", "cycle"].map((v) => (
            <Button
              key={v}
              secondary={vehicle !== v}
              disabled={locked}
              onPress={() => setVehicle(v)}
            >
              {v === "cycle" ? "Bicycle" : "Motorbike / scooter"}
            </Button>
          ))}
          {Object.entries(fields).map(([key, label]) => (
            <View key={key}>
              {docs[key] && (
                <Image
                  resizeMode="contain"
                  source={{ uri: "data:image/jpeg;base64," + docs[key] }}
                  style={{ width: "100%", height: 120 }}
                />
              )}
              <Button secondary disabled={locked} onPress={() => choose(key)}>
                {(docs[key] ? "Replace · " : "Upload · ") + label}
              </Button>
            </View>
          ))}
          <Text style={ui.muted}>
            I agree to share these test documents with the owner for review.
            Images are removed from the application after approval or rejection.
          </Text>
          <Switch
            accessibilityLabel="Consent to document review"
            value={consent}
            onValueChange={setConsent}
          />
          <Button
            disabled={
              locked ||
              !consent ||
              name.trim().length < 2 ||
              !/^[6-9][0-9]{9}$/.test(phone) ||
              !Object.keys(fields).every((k) => docs[k])
            }
            onPress={submit}
          >
            Submit for owner approval
          </Button>
        </>
      ) : (
        <Text style={ui.text}>
          {messages[status] || "Checking application…"}
        </Text>
      )}
      {!!error && <Text style={ui.text}>{error}</Text>}
      <Button
        secondary
        disabled={locked}
        onPress={() => {
          setError("");
          retry((n) => n + 1);
          refresh();
        }}
      >
        Check approval
      </Button>
    </View>
  );
}
