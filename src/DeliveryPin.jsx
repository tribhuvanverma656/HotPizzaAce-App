import React, { useState } from "react";
import { View, Pressable, Linking } from "react-native";
import * as Location from "expo-location";
import { Text } from "./Language";
import { Button, ui } from "./ui";
import { Tile, project } from "./RiderMap";

export default function DeliveryPin({ saved, onSave, disabled }) {
  const [point, setPoint] = useState(saved || null);
  const [zoom, setZoom] = useState(saved ? 17 : 14);
  const [width, setWidth] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const center = point || { lat: 26.4328595, lon: 80.3007026 };
  const size = 256 * 2 ** zoom;
  const { x, y } = project(center.lat, center.lon, size);
  const left = x - width / 2,
    top = y - 120;
  function choose(lat, lon) {
    if (!(lat >= 26.15 && lat <= 26.71 && lon >= 79.99 && lon <= 80.61)) {
      setError("Outside Kanpur. Tap the delivery address on the map.");
      return;
    }
    setPoint({ lat: +lat.toFixed(6), lon: +lon.toFixed(6) });
    setError("");
    onSave(null);
  }
  async function locate() {
    setBusy(true);
    try {
      if (!(await Location.requestForegroundPermissionsAsync()).granted)
        throw Error();
      const { coords } = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      choose(coords.latitude, coords.longitude);
      setZoom(17);
    } catch {
      setError("GPS unavailable. Tap the map to choose your delivery point.");
    } finally {
      setBusy(false);
    }
  }
  const tiles = [];
  if (width)
    for (
      let i = Math.floor(left / 256);
      i < Math.ceil((left + width) / 256);
      i++
    )
      for (let j = Math.floor(top / 256); j < Math.ceil((top + 240) / 256); j++)
        tiles.push(
          <Tile
            key={zoom + "-" + i + "-" + j}
            zoom={zoom}
            x={i}
            y={j}
            left={i * 256 - left}
            top={j * 256 - top}
          />,
        );
  return (
    <View style={ui.card}>
      <Text style={ui.heading}>Delivery pin · required</Text>
      <Text style={ui.muted}>
        Tap your entrance on the map or use GPS. Confirm the red dot for this
        order. Your location is saved for delivery and route pay.
      </Text>
      <Button secondary disabled={disabled || busy} onPress={locate}>
        {busy ? "Locating…" : "Use GPS for pin"}
      </Button>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{
          height: 240,
          overflow: "hidden",
          borderRadius: 12,
          backgroundColor: "#e7ebe6",
        }}
      >
        {tiles}
        <Pressable
          accessibilityLabel="Choose delivery location"
          disabled={busy || disabled}
          style={{ position: "absolute", inset: 0 }}
          onPress={({ nativeEvent: e }) => {
            choose(
              (Math.atan(
                Math.sinh(Math.PI * (1 - (2 * (top + e.locationY)) / size)),
              ) *
                180) /
                Math.PI,
              ((left + e.locationX) * 360) / size - 180,
            );
          }}
        />
        {!!point && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 110,
              left: width / 2 - 10,
              width: 20,
              height: 20,
              borderRadius: 10,
              borderWidth: 3,
              borderColor: "white",
              backgroundColor: "#c92e22",
            }}
          />
        )}
        <Text
          onPress={() =>
            Linking.openURL("https://www.openstreetmap.org/copyright")
          }
          style={{
            position: "absolute",
            bottom: 0,
            right: 0,
            backgroundColor: "white",
            fontSize: 11,
          }}
        >
          © OpenStreetMap contributors
        </Text>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Button
          secondary
          disabled={zoom <= 12}
          onPress={() => setZoom(zoom - 1)}
        >
          − Zoom out
        </Button>
        <Button
          secondary
          disabled={zoom >= 19}
          onPress={() => setZoom(zoom + 1)}
        >
          + Zoom in
        </Button>
      </View>
      {!!point && (
        <Text style={ui.muted}>
          {point.lat}, {point.lon}
        </Text>
      )}
      {!!error && <Text style={ui.error}>{error}</Text>}
      <Button
        disabled={!point || busy || disabled || !!saved}
        onPress={() => onSave(point)}
      >
        {saved ? "✓ Location confirmed" : "Confirm delivery location"}
      </Button>
    </View>
  );
}
