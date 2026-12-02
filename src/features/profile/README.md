# Profile

Account settings shared by the manager and employee experiences, in three parts:

1. **Personal profile** – profile picture (all roles: upload with crop and preview, replace,
   remove), display name (editable by owners/managers; read-only for employees), login email,
   language (every role, stored on the profile and used for push messages).
2. **Employment information** – business, role, location and, for employees, department,
   position, contract, start date and phone. Read-only here; employees send correction
   requests (`components/ChangeRequestSheet`), owners/managers review them on the Team screen.
3. **Account security** – `/security` (`screens/AccountSecurityScreen`): current session,
   verified login-email change, password change with re-authentication, sign out on this
   device / other devices / everywhere; `/account` for export and deletion.

The UI rules in `domain/permissions.ts` mirror the database
(`supabase/migrations/20261208090000_profile_account_settings.sql`); the database enforces them.
See [docs/PERMISSIONS.md](../../../docs/PERMISSIONS.md).
