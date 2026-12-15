const clean = (value) =>
  typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
function join(parts) {
  const seen = new Set();
  return parts
    .map(clean)
    .filter((value) => {
      const key = value.toLowerCase();
      if (!value || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(", ");
}
export function addressFromLocation(place) {
  if (
    !place ||
    (place.isoCountryCode && place.isoCountryCode.toUpperCase() !== "IN")
  )
    return null;
  const street = [place.streetNumber, place.street]
    .map(clean)
    .filter(Boolean)
    .join(" ");
  const locality = join([place.district, place.city || place.subregion]);
  const postalCode = clean(place.postalCode).replace(/\s/g, "");
  const address = join([place.name, street]) || clean(place.formattedAddress);
  if (!address && !locality) return null;
  return {
    address: address.slice(0, 300),
    locality: locality.slice(0, 100),
    postalCode: /^[1-9]\d{5}$/.test(postalCode) ? postalCode : "",
    landmark: "",
  };
}
