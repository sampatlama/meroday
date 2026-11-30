# Navigation

Expo Router (file-based) with a root stack and one bottom-tab navigator per role.

```
src/app/
├── _layout.tsx            Providers + root Stack with Stack.Protected guards
├── index.tsx              Redirect by access state (sign-in, onboarding, invite, home)
├── (auth)/                sign-in, sign-up, forgot-password
├── onboarding/            welcome, business (steps 1–3), location (step 4)
├── join.tsx, invite.tsx   paste an invite link / accept an invitation
├── reset-password.tsx, auth-callback.tsx   email link targets
├── invite-member.tsx, locations.tsx        manager/owner screens (modal / pushed)
├── manager/_layout.tsx    Tabs: dashboard · schedule · employees · profile
├── employee/_layout.tsx   Tabs: home · shifts · statistics · profile
├── dev/components.tsx     Component gallery (guarded by __DEV__)
└── +not-found.tsx
```

| Manager tab | Route                | Screen                                           |
| ----------- | -------------------- | ------------------------------------------------ |
| Dashboard   | `/manager/dashboard` | Week stats, today's shifts                       |
| Schedule    | `/manager/schedule`  | Week navigator, day strip, shifts per day        |
| Employees   | `/manager/employees` | Team members, pending invitations, invite        |
| Profile     | `/manager/profile`   | Identity, business, switcher, language, sign out |

| Employee tab | Route                  | Screen                                |
| ------------ | ---------------------- | ------------------------------------- |
| Home         | `/employee/home`       | Next shift, week hours, upcoming      |
| Shifts       | `/employee/shifts`     | Own published shifts by week/day      |
| Statistics   | `/employee/statistics` | Planned hours this/last week, per day |
| Profile      | `/employee/profile`    | Same profile view as managers         |

Route files only re-export screen components from `src/features/*/screens`.

The tabs use Expo Router's JavaScript tabs (`expo-router/js-tabs`) with our own `BottomTabBar`,
so the bar looks identical on iOS and Android and matches the design system. Native tabs
(`expo-router/native-tabs`) were not used because they limit custom styling and the dev bar.

## Role-based guards

The root layout derives guards from `useAppAccess()`: the restored Supabase session plus the
memberships the server returns under RLS (see [AUTHENTICATION.md](../AUTHENTICATION.md)).

| Area                                                   | Reachable when                                            |
| ------------------------------------------------------ | --------------------------------------------------------- |
| `(auth)/sign-in`, `sign-up`, `forgot-password`, `join` | signed out                                                |
| `onboarding/*`                                         | signed in without a business, or owner without a location |
| `manager/*`, `invite-member`, `locations`              | active business role is owner or manager                  |
| `employee/*`                                           | active business role is employee                          |
| `invite`, `reset-password`, `auth-callback`            | always (opened from links)                                |
| `dev/components`                                       | development builds                                        |

When a guard turns false (e.g. on sign-out), Expo Router leaves the area and `index` redirects.
**The guards only choose UI. Data access is authorised by Supabase RLS.**

The earlier development-only preview-role switcher was removed in milestone 4.

Known limitation: opening a protected deep link on a cold start lands on the role's home,
because guards are closed while the session is restored.
