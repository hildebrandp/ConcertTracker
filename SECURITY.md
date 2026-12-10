# ConcertTracker security

This document describes how ConcertTracker protects account credentials, sessions, and concert data. The [server deployment guide](README.md#host-on-a-server) covers Docker and Caddy configuration. The [login checklist](todo_login.md) tracks the remaining checks before public exposure.

## How sign-in works

1. The browser sends the username and password to the backend. In production, the frontend and API share a single HTTPS origin. The backend checks the request origin, validates the input, and applies MariaDB-backed rate limits by client IP and account. Invalid credentials produce the same response for unknown, inactive, and incorrectly authenticated accounts.
2. The backend verifies the password against the account's stored hash. If the account must change its initial password, it has to complete that step before receiving a regular session.
3. If a second factor is enrolled or required, the server issues a short-lived, single-use challenge. The production Compose stack requires MFA for administrators. Users can use an enrolled passkey or an authenticator code. When both are enrolled, either can satisfy the second-factor challenge. A trusted browser can skip this challenge after a successful password check while its trust remains valid.
4. After the required checks pass, the server generates a random 256-bit session token and sets it in a cookie. MariaDB stores the SHA-256 digest of the token and checks the account and session state on subsequent requests.

## How passwords are hashed

ConcertTracker stores password hashes using **Argon2id** with **64 MiB of memory**, **three iterations**, and **parallelism of one**. The Argon2 library generates a random salt for each hash and encodes the salt and parameters in the stored value. A salt is public metadata that makes identical passwords produce different hashes. The memory and time costs make large-scale guessing more expensive if the database is copied.

On sign-in, the backend asks Argon2 to verify the submitted password using the stored salt and parameters. The database stores the hash and the information needed to verify it. It does not store a recoverable copy of the password. Password changes, setup links, and password resets use the same hashing function. New user-chosen passwords must meet the length policy and pass a local blocklist check. Operators can extend the blocklist through `PASSWORD_BLOCKLIST_SHA256`. [Password hashing implementation](backend/src/auth/passwords.ts) · [Password policy](backend/src/auth/passwordPolicy.ts)

SHA-256 is used for randomly generated tokens, which already have high entropy. Human-chosen passwords use Argon2id.

## Passkeys, authenticator codes, and recovery

- **Passkeys.** The authenticator retains the private key. The server stores the public key and verifies WebAuthn responses against the challenge and the configured origin and relying party.
- **Authenticator codes (TOTP).** The authenticator and server share a secret. The server encrypts the stored secret with AES-256-GCM using `TOTP_ENCRYPTION_KEY`. It validates six-digit codes in 30-second steps and records the last accepted time step to reject reuse. Keep the encryption key separate from the database backup.
- **Recovery.** Account activation and password reset use expiring, single-use links whose token digests are stored in MariaDB. MFA recovery codes are also stored as digests and can be used once. A password reset revokes sessions and keeps existing MFA requirements. [Authenticator and recovery guide](backend/README.md#authenticator-codes-und-vertrauenswürdige-browser)

## Sessions and browser trust

- The production session cookie is `__Host-ct_session` with `HttpOnly`, `Secure`, `SameSite=Lax`, and `Path=/`. The backend enforces expiry and revocation in MariaDB. Signing out revokes the current session. Password resets, password changes, role changes, and account deactivation revoke affected sessions.
- A standard session expires after **30 minutes of inactivity** or **eight hours at most**. Selecting **Stay signed in for 7 days** creates a seven-day session. Ordinary activity does not extend the seven-day expiry.
- **Trust this browser for 30 days** is a separate option during TOTP sign-in. The server stores a digest of a random browser token and verifies it after the password on subsequent logins. The option skips MFA prompts for up to 30 days. Users can revoke trust from their settings.
- Deleting concert data and replacing it with a backup require fresh confirmation with the password and, where enrolled, a second factor. The confirmation can be used once for the specific action.

## Data access and deployment

The backend checks the session and role on protected routes. Concert queries use the account from the verified session. The venue catalog is shared, and administrators control changes to existing venue records. A user can explicitly share a limited concert profile through a revocable link that requires the viewer to sign in.

Authenticated write requests require a session-bound CSRF token and the configured origin. The production stack terminates HTTPS at Caddy, sets security headers, disables Swagger, and keeps the application and database services on Docker networks without publishing their ports. The MariaDB runtime account on new server volumes has data access privileges. Schema changes use separate administrative privileges.

Before public deployment, finish the admin setup privately, remove the initial password from the deployment configuration, verify the HTTPS and login flow from an external network, and test recovery from an encrypted database backup. The [recovery procedure](backend/README.md#betrieb-backup-und-wiederherstellung) invalidates restored sessions, trusted browsers, one-time links, and recovery codes before the application starts.
