import LocationAddress from "./LocationAddress";
import React, { useEffect, useRef, useState } from "react";
import { Alert,  TextInput, View } from "react-native";
import {Text} from "./Language";
import { randomUUID } from "expo-crypto";
import { commerce } from "./customer-api";
import { Brand, Button, ui } from "./ui";

const fields = [
  ["name", "Recipient name", 80],
  ["phone", "Mobile number", 10, "phone-pad"],
  ["address", "House and street", 300],
  ["locality", "Locality", 100],
  ["postalCode", "PIN code", 6, "number-pad"],
  ["landmark", "Landmark (optional)", 150],
  ["instructions", "Delivery instructions (optional)", 300],
];
export default function AddressBook({
  branch,
  userId,
  draft,
  onChoose,
  onClose,
}) {
  const [book, setBook] = useState(null),
    [edit, setEdit] = useState(null);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const lock = useRef(false),
    alive = useRef(false);
  async function request(body) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const next = await commerce(userId, ["addresses"], body);
      if (!Array.isArray(next.addresses) || !Number.isInteger(next.revision))
        throw new Error("The address book could not be loaded.");
      if (alive.current) {
        setBook(next);
        setEdit(null);
      }
    } catch (e) {
      if (alive.current) setError(e.message);
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    request();
    return () => {
      alive.current = false;
    };
  }, [userId]);
  function openEditor(address) {
    setError("");
    const source = address?.customer || draft || {};
    setEdit({
      expectedRevision: book.revision,
      existing: !!address,
      id: address?.id || randomUUID(),
      label: address?.label || "",
      isDefault: address?.isDefault || false,
      customer: Object.fromEntries(
        fields.map(([key]) => [key, source[key] || ""]),
      ),
    });
  }
  function save() {
    const { existing, expectedRevision, ...address } = edit;
    request({
      action: existing ? "update" : "create",
      expectedRevision,
      address,
    });
  }
  return (
    <View style={ui.card}>
      <Brand title={edit ? "Delivery address" : "Saved addresses"} />
      <Text style={ui.title}>
        {edit ? "Help us find you." : "Your favourite places."}
      </Text>
      {!!error && (
        <Text accessibilityLiveRegion="polite" style={ui.error}>
          {error}
        </Text>
      )}
      {busy && <Text style={ui.muted}>Updating address book…</Text>}
      {edit ? (
        <>
          <LocationAddress
            key={edit.id}
            branch={branch}
            disabled={busy}
            onApply={(place) =>
              setEdit(
                (old) =>
                  old && { ...old, customer: { ...old.customer, ...place } },
              )
            }
          />
          <Text style={ui.muted}>Address label</Text>
          <TextInput
            accessibilityLabel="Address label"
            placeholder="Home or work"
            style={ui.input}
            maxLength={40}
            value={edit.label}
            onChangeText={(label) => setEdit({ ...edit, label })}
          />
          {fields.map(([key, label, max, keyboardType]) => (
            <View key={key} style={{ gap: 4 }}>
              <Text style={ui.muted}>{label}</Text>
              <TextInput
                accessibilityLabel={label}
                style={ui.input}
                value={edit.customer[key]}
                maxLength={max}
                keyboardType={keyboardType}
                onChangeText={(text) =>
                  setEdit({
                    ...edit,
                    customer: { ...edit.customer, [key]: text },
                  })
                }
              />
            </View>
          ))}
          <Button disabled={busy || !edit.label.trim()} onPress={save}>
            Save address
          </Button>
          <Button secondary disabled={busy} onPress={() => setEdit(null)}>
            Discard edits
          </Button>
        </>
      ) : (
        <>
          {book?.addresses.length === 0 && (
            <Text style={ui.muted}>Your address book is empty.</Text>
          )}
          {book?.addresses.map((a) => (
            <View key={a.id} style={ui.card}>
              <Text style={ui.heading}>
                {a.label}
                {a.isDefault ? " · Default" : ""}
              </Text>
              <Text style={ui.text}>
                {[
                  a.customer.address,
                  a.customer.locality,
                  a.customer.postalCode,
                ].join(", ")}
              </Text>
              {onChoose && (
                <Button disabled={busy} onPress={() => onChoose(a.customer)}>
                  Deliver here
                </Button>
              )}
              <View style={ui.row}>
                <Button secondary disabled={busy} onPress={() => openEditor(a)}>
                  Edit
                </Button>
                {!a.isDefault && (
                  <Button
                    secondary
                    disabled={busy}
                    onPress={() =>
                      request({
                        action: "default",
                        id: a.id,
                        expectedRevision: book.revision,
                      })
                    }
                  >
                    Make default
                  </Button>
                )}
                <Button
                  secondary
                  disabled={busy}
                  onPress={() =>
                    Alert.alert("Remove saved address?", a.label, [
                      { text: "Keep", style: "cancel" },
                      {
                        text: "Remove",
                        style: "destructive",
                        onPress: () =>
                          request({
                            action: "remove",
                            id: a.id,
                            expectedRevision: book.revision,
                          }),
                      },
                    ])
                  }
                >
                  Remove
                </Button>
              </View>
            </View>
          ))}
          {book && book.addresses.length < 10 && (
            <Button secondary disabled={busy} onPress={() => openEditor(null)}>
              Add address
            </Button>
          )}
          <Button secondary disabled={busy} onPress={() => request()}>
            Refresh addresses
          </Button>
        </>
      )}
      <Button secondary disabled={busy} onPress={onClose}>
        Close address book
      </Button>
    </View>
  );
}
