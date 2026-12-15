# Hot Pizza Ace Mobile

A React Native and Expo app for ordering food and managing deliveries. The customer and rider experiences share one app. This snapshot is based on version 0.6.8.

## Features

- Customers can browse the menu, sync a cart, confirm a delivery pin, track orders and view rewards.
- Riders can manage assignments, confirm pickup, share trip location and verify delivery codes.
- Rider history separates cash collections from distance pay and shows minimum payouts, payments received and the remaining balance.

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
