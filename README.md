<p align="center"><img src="assets/icon.png" alt="Hot Pizza Ace" width="96"></p>

# Hot Pizza Ace Mobile

**[Download the latest Android app](https://hotpizzaace.com/android)** · [Order on the website](https://hotpizzaace.com) · [Developer setup](#local-setup)

Hot Pizza Ace brings customers and delivery partners into one Android app. Customers can place and track a pizza order. Riders can manage assigned deliveries, collect cash and check their earnings. The app includes English and Hindi interface options.

## App screenshots

These Android screenshots use staging orders and sample payouts. Select any screen to open the full image.

### Customer

| Browse the menu | Redeem rewards | Track the order |
| :---: | :---: | :---: |
| <a href="docs/screenshots/customer-menu.png"><img src="docs/screenshots/customer-menu.png" width="250" alt="Menu categories, food photos, prices and the View bag button"></a> | <a href="docs/screenshots/customer-checkout.png"><img src="docs/screenshots/customer-checkout.png" width="250" alt="Checkout with Ace coins, a coupon and the order total"></a> | <a href="docs/screenshots/customer-tracking.png"><img src="docs/screenshots/customer-tracking.png" width="250" alt="Order progress from confirmation through delivery and the rating option"></a> |

### Delivery partner

| Confirm pickup | Answer a customer call | Review earnings |
| :---: | :---: | :---: |
| <a href="docs/screenshots/rider-pickup.png"><img src="docs/screenshots/rider-pickup.png" width="250" alt="Prepaid delivery showing zero cash to collect, directions and pickup confirmation"></a> | <a href="docs/screenshots/rider-call.png"><img src="docs/screenshots/rider-call.png" width="250" alt="Incoming in-app call with Answer and Decline controls"></a> | <a href="docs/screenshots/rider-earnings.png"><img src="docs/screenshots/rider-earnings.png" width="250" alt="Delivery history showing kilometres, minimum payout, paid amounts and outstanding balance"></a> |

## Install or update

1. Open the [official Android download page](https://hotpizzaace.com/android) on your phone.
2. Download the APK and open it to install or update Hot Pizza Ace. Keep the existing app installed when updating.
3. For orders, use customer mode. For deliveries, choose **Delivery partner login** on the customer sign-in screen. New riders need restaurant approval before they can receive orders.

Supported website-installed versions check for updates on launch and when returning to the foreground, at most once an hour per session. The update prompt opens the official download page. Android asks you to confirm installation.

| Android release | Details |
| --- | --- |
| Source snapshot | 0.6.8 · build 34 |
| Direct download | [Hot Pizza Ace 0.6.8 APK · 69 MiB](https://hotpizzaace.com/releases/Hot-Pizza-Ace-0.6.8-dee3f2e0bc04.apk) |
| Package | `com.hotpizzaace.ordering` |
| Release highlight | Rider history shows when the minimum payout applied to a trip. |

The direct link is specific to this build. Use the [download page](https://hotpizzaace.com/android) for future releases. This repository also contains an iOS project. The APK is for Android only.

<details>
<summary>Verify the 0.6.8 APK</summary>

The signed release is 72,331,700 bytes. Its SHA-256 checksum is

```text
dee3f2e0bc04f8483f8d5dc3cf843754d64a0784173a14645ae2a8e93b6a3069
```

</details>

## For customers

| Step | What you can do |
| --- | --- |
| Choose a meal | Browse the menu, choose sizes and extras, save favourites or reorder a previous meal. |
| Review the cart | Sign in with the same account on the website and app to sync the cart. Review offers and redeem eligible Ace coins. |
| Check out | Choose pickup or delivery. For delivery, select the entrance on the map or use GPS, then confirm the pin before payment. |
| Pay | Use Razorpay or choose cash on delivery when the restaurant offers it. |
| Track the order | Follow preparation and dispatch, see the latest available rider location and contact the rider during an active trip. |
| Receive the order | Share the delivery code when the order arrives. Use the order screen for ratings, support requests and restaurant replies. |

## For delivery partners

1. **Go online.** Approved riders can receive assignment notifications and open the order in **Trips**.
2. **Confirm pickup.** Enable location and grant permission. Pickup starts trip tracking for the customer and restaurant. Completing the delivery stops sharing.
3. **Follow directions.** Open navigation and use trip updates or an in-app voice call when you need help finding the customer.
4. **Check payment.** For a prepaid order, collect ₹0. For COD, give change first, enter the cash retained and confirm it before entering the customer's six-digit delivery code.
5. **Check History.** Review the route distance, rate, minimum, amount earned, payment status and recorded payment time. Pending routes are excluded from totals until calculated.

### How rider pay works

For eligible new Barra orders, the restaurant sets a rate per kilometre and a minimum per delivery. The backend uses Geoapify road distance from the restaurant to the confirmed delivery point. Extra distance travelled by the rider does not increase the payout.

| Example route | Rate | Minimum | Distance calculation | Rider earns |
| --- | ---: | ---: | ---: | ---: |
| 547 m | ₹5/km | ₹10 | ₹2.74 | **₹10.00** |
| 2.061 km | ₹20/km | ₹10 | ₹41.22 | **₹41.22** |

These examples use test rates. The owner manages rates and records individual payments under **Delivery Partners → Rider payouts** in the separate restaurant dashboard. Recording a payment updates Paid and Due. The restaurant transfers the money separately. COD cash deposits and bonuses are tracked separately from distance pay.

## Permissions and privacy

- **Location** helps customers choose a delivery point. Riders need it for pickup and active trip tracking.
- **Notifications** support assignment, order and incoming call alerts. Availability depends on device permissions and connectivity.
- **Microphone** enables internet voice calls. The app hides personal phone numbers during these calls. A direct connection may reveal an IP address to the other participant.
- **Photo library** lets riders select application documents for restaurant review.

## Technology and source

| Area | Implementation |
| --- | --- |
| Mobile UI | React Native 0.88, React 19 and Expo SDK 58 in [src](src/) |
| Ordering and payment | [Customer checkout](src/CustomerFlow.jsx), [delivery map](src/DeliveryPin.jsx) and Razorpay |
| Rider workflows | [Trips](src/Rider.jsx), [earnings](src/RiderCash.jsx) and [trip calls](src/TripContact.jsx) |
| Native projects | [Android](android/) and [iOS](ios/) |
| Backend integration | Supabase authentication, database functions and separately hosted services |
| Tests | [Node tests](tests/) and local PostgreSQL checks using PGlite |

## Local setup

Use Node.js 24 and pnpm. Run these commands from the project root.

```sh
pnpm install --frozen-lockfile
pnpm test
```

For a development build, copy `.env.example` to `.env.local` and supply an authorized staging publishable key, support email and restaurant phone. The phone should include the country code. The public copy reads these contact details from environment variables. All EXPO_PUBLIC values are visible to app users.

Use a native development build because the app depends on native modules. Android requires the Android SDK, a compatible JDK and a local debug keystore at `android/app/debug.keystore`. Run `pnpm android`. The iOS project requires macOS, Xcode and CocoaPods. Run `pnpm ios`.

## Project scope

The app relies on separately managed Supabase services, payment processing, mapping and push notifications. The deployment identifiers in `src/release-policy.mjs` restrict checkout to approved environments. Configure your own services and matching policies for a separate deployment.

The SQL files under `supabase/migrations` support the local database tests and cover only part of the backend. They are not a standalone deployment. Server credentials, Firebase configuration, signing keys, production records, the owner dashboard and release binaries are excluded.

## Related project

[Hot Pizza Ace website and restaurant dashboard](https://github.com/tribhuvanverma656/Hotpizzaace)
