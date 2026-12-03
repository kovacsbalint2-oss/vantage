# Security policy

Please do not report security problems in public issues.

Use GitHub's **private vulnerability reporting** on this repository (Security → Report a vulnerability). Describe the issue, how to reproduce it and the impact you expect. You will get an answer as soon as the maintainers can look at it; please allow time for a fix before disclosing.

## Scope notes for self-hosters

- Set a strong `ADMIN_PASSWORD` (or `ADMIN_PASSWORD_HASH`) and a random `SESSION_SECRET`; use `SECURE_COOKIE=true` behind HTTPS.
- `WRITE_ACCESS=all` lets anyone who can reach the server edit after giving a name. Put the server behind your own authentication (reverse proxy, VPN) if that is not what you want.
- AI and Jira keys stay on the server; they are never sent to the browser.
- Back up `DATA_DIR`; snapshots inside it are not a substitute for an off-site backup.
