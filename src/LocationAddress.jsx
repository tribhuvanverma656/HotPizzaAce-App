import RiderMap from "./RiderMap";
import React, { useEffect, useRef, useState } from "react";
import {  View } from "react-native";
import {Text} from "./Language";
import * as Location from "expo-location";
import { addressFromLocation } from "./location-address.mjs";
import { servesPin } from "./ordering.mjs";
import { Button, ui } from "./ui";

export default function LocationAddress({ branch, disabled, onApply }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [place, setPlace] = useState(null);
  const [pin, setPin] = useState(null);
  const [preview, setPreview] = useState(false);
  const serial = useRef(0);
  const timer = useRef(null);
  useEffect(
    () => () => {
      serial.current++;
      clearTimeout(timer.current);
    },
    [],
  );
  async function locate() {
    if (busy || disabled) return;
    const id = ++serial.current;
    setBusy(true);
    setPin(null);
    setPreview(false);
    setMessage("");
    setPlace(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (serial.current !== id) return;
      if (!permission.granted) {
        setMessage(
          "Location is off for this app. Allow it in Settings or type your address below.",
        );
        return;
      }
      timer.current = setTimeout(() => {
        if (serial.current !== id) return;
        serial.current++;
        setBusy(false);
        setMessage("Location took too long. Try again or type your address.");
      }, 20000);
      if (!(await Location.hasServicesEnabledAsync())) {
        if (serial.current === id)
          setMessage("Turn on device location or type your address below.");
        return;
      }
      if (serial.current !== id) return;
      const { coords } = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      if (serial.current !== id) return;
      if (Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)) {
        setPin({ lat: coords.latitude, lon: coords.longitude });
        setPreview(true);
      }
      const results = await Location.reverseGeocodeAsync({
        latitude: coords.latitude,
        longitude: coords.longitude,
      });
      if (serial.current !== id) return;
      const match = results.map(addressFromLocation).find(Boolean);
      if (!match) {
        setMessage("No nearby Indian address found. Enter it manually.");
        return;
      }
      setPlace(match);
    } catch {
      if (serial.current === id)
        setMessage(
          "Couldn’t find your address. Try again or enter it manually.",
        );
    } finally {
      if (serial.current === id) {
        clearTimeout(timer.current);
        setBusy(false);
      }
    }
  }
  return (
    <View style={{ gap: 9 }}>
      <Button disabled={disabled || busy} onPress={locate}>
        {busy ? "Finding your address…" : "Use my current location"}
      </Button>
      {pin && (
        <Button secondary onPress={() => setPreview(value => !value)}>
          {preview ? "Hide location map" : "Show my location on map"}
        </Button>
      )}
      {pin && preview && (
        <View style={{gap: 6}}>
          <RiderMap fix={pin} label="Your location" />
          <Text style={ui.muted}>Your GPS pin · {pin.lat.toFixed(5)}, {pin.lon.toFixed(5)}</Text>
        </View>
      )}
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={ui.muted}>
          {message}
        </Text>
      )}
      {place && (
        <View style={[ui.card, { backgroundColor: "#F7F6F2" }]}>
          <Text style={ui.heading}>Is this your area?</Text>
          <Text style={ui.text}>
            {[place.address, place.locality, place.postalCode]
              .filter(Boolean)
              .join(", ")}
          </Text>
          {!!branch &&
            !!place.postalCode &&
            !servesPin(branch, place.postalCode) && (
              <Text style={ui.error}>
                This PIN is outside {branch.name}’s delivery area. Check the PIN
                or try pickup.
              </Text>
            )}
          <Text style={ui.muted}>
            This replaces the street, locality, PIN and landmark. Check your
            house number and PIN before saving.
          </Text>
          <Button
            disabled={disabled}
            onPress={() => {
              setPin(null);
              onApply(place);
              setPlace(null);
              setMessage("Check your house number, street and PIN below.");
            }}
          >
            Use this address
          </Button>
          <Button secondary onPress={() => { setPlace(null); setPin(null); }}>
            Keep my address
          </Button>
        </View>
      )}
    </View>
  );
}
