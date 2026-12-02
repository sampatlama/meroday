# Meroday documentation

| Document                                                               | Purpose                                                     |
| ---------------------------------------------------------------------- | ----------------------------------------------------------- |
| [architecture/overview.md](architecture/overview.md)                   | Product scope, tech stack, layering and core rules          |
| [architecture/project-structure.md](architecture/project-structure.md) | Folder layout and where new code goes                       |
| [architecture/design-system.md](architecture/design-system.md)         | Tokens, components, accessibility, text length              |
| [architecture/navigation.md](architecture/navigation.md)               | Routes, role tabs, dev preview-role switcher                |
| [AUTHENTICATION.md](AUTHENTICATION.md)                                 | Sign-up, sign-in, reset, onboarding, invitations            |
| [DATABASE.md](DATABASE.md)                                             | Tables, constraints, functions, storage, DB tests           |
| [PERMISSIONS.md](PERMISSIONS.md)                                       | Who can read/write what; escalation and invitation security |
| [CALENDAR.md](CALENDAR.md)                                             | Employee calendar export: permissions, sync rules, storage  |
| [NOTIFICATIONS.md](NOTIFICATIONS.md)                                   | Push notifications, privacy, dedupe; planned working time   |
| [RELEASE.md](RELEASE.md)                                               | Environments, builds, email, Auth, functions, cron, Sentry  |
| [BACKUP_RECOVERY.md](BACKUP_RECOVERY.md)                               | Backups, PITR targets, restore runbook                      |
| [development.md](development.md)                                       | Local setup, scripts, code style and testing                |
| [roadmap.md](roadmap.md)                                               | Milestones and their status                                 |
| [decisions/](decisions/)                                               | Architecture Decision Records (ADRs)                        |

Update these documents whenever an architectural change is made. Record significant
decisions as a new ADR in `decisions/` (`NNNN-short-title.md`), never by rewriting an old one.
