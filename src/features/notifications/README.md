# Notifications

Push notification permission, device registration, preferences and tap routing (Expo
Notifications). Delivery happens on the server (`supabase/functions/send-push`).
Full description: [docs/NOTIFICATIONS.md](../../../docs/NOTIFICATIONS.md).

- `domain/` pure logic: permission mapping, preferences (zod), registration refresh rule, routing.
- `api/devicePush.ts` the only module that touches `expo-notifications` (degrades to
  "unavailable" on web, simulators and Expo Go).
- `api/notificationApi.ts` Supabase RPCs/tables (tokens only via RPC; never readable).
- `hooks/usePushNotifications.ts` permission, soft-prompt card, registration bridge (mounted in
  the root layout), sign-out unregistration, preferences.
- `screens/NotificationSettingsScreen.tsx` route `/notification-settings` (Profile → Notifications).
