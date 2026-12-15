import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Image, Linking, StyleSheet,  View } from "react-native";
import {Text} from "./Language";

const zoom = 15;
const tileSize = 256;
const world = tileSize * 2 ** zoom;
const height = 228;
const headers = { "User-Agent": "HotPizzaAce/0.4.6 (+https://hotpizzaace.com)" };

export function project(lat, lon, size = world) {
  const radians = Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180;
  return { x: size * (lon + 180) / 360, y: size * (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2 };
}

export function Tile({ x, y, left, top, zoom = 15 }) {
  const [state, setState] = useState("loading");
  const [attempt, retry] = useState(0);
  return <View style={{ position: "absolute", left, top, width: tileSize, height: tileSize }}>
    <Image
      key={attempt}
      accessible={false}
      style={StyleSheet.absoluteFill}
      source={{ uri: `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`, headers }}
      onError={() => setState("failed")}
      onLoad={() => setState("ready")}
    />
    {state === "loading" && <ActivityIndicator accessibilityLabel="Loading map" style={StyleSheet.absoluteFill} />}
    {state === "failed" && <Text accessibilityRole="button" onPress={() => {
      setState("loading");
      retry(n => n + 1);
    }} style={{ padding: 16, color: "#495149", textAlign: "center" }}>Map unavailable. Tap to retry</Text>}
  </View>;
}

export default function RiderMap({ fix, label = "Rider marker" }) {
  const [width, setWidth] = useState(0);
  const point = project(fix.lat, fix.lon);
  const anchor = useRef(point);
  const offset = useRef(new Animated.ValueXY()).current;
  const dx = point.x - anchor.current.x, dy = point.y - anchor.current.y;
  const recenter = Math.abs(dx) > width / 2 - 20 || Math.abs(dy) > height / 2 - 26;
  const center = recenter ? point : anchor.current;
  const left = center.x - width / 2, top = center.y - height / 2;

  useEffect(() => {
    if (!width) return;
    if (recenter) {
      anchor.current = { x: point.x, y: point.y };
      offset.setValue({ x: 0, y: 0 });
      return;
    }
    const move = Animated.timing(offset, { toValue: { x: dx, y: dy }, duration: 650, useNativeDriver: true });
    move.start();
    return () => move.stop();
  }, [width, point.x, point.y, recenter, dx, dy, offset]);

  const tiles = [];
  if (width > 0) {
    for (let x = Math.floor(left / tileSize); x < Math.ceil((left + width) / tileSize); x++) {
      for (let y = Math.max(0, Math.floor(top / tileSize)); y < Math.min(2 ** zoom, Math.ceil((top + height) / tileSize)); y++) {
        tiles.push(<Tile key={x + ":" + y} x={(x + 2 ** zoom) % 2 ** zoom} y={y}
          left={x * tileSize - left} top={y * tileSize - top}/>);
      }
    }
  }
  return <View onLayout={e => setWidth(e.nativeEvent.layout.width)}
    style={{ height, borderRadius: 12, overflow: "hidden", backgroundColor: "#e7ebe6" }}>
    {tiles}
    {width > 0 && <Animated.View accessible accessibilityRole="image"
      accessibilityLabel={`${label} at ${fix.lat.toFixed(5)}, ${fix.lon.toFixed(5)}`}
      style={{ position: "absolute", left: width / 2 - 11, top: height / 2 - 11, width: 22, height: 22,
        backgroundColor: "#a92315", borderColor: "#fff", borderWidth: 3, borderRadius: 11,
        elevation: 2, transform: offset.getTranslateTransform() }}/>}
    <Text accessibilityRole="link" onPress={() => Linking.openURL("https://www.openstreetmap.org/copyright").catch(() => {})}
      style={{ position: "absolute", bottom: 0, right: 0, color: "#214d35", backgroundColor: "white", paddingHorizontal: 4, fontSize: 11 }}>
      © OpenStreetMap contributors
    </Text>
  </View>;
}
