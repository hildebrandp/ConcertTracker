FROM mariadb:10.11

# MariaDB executes these files in filename order on a fresh data volume.
COPY backend/database/concert_tracker.sql /docker-entrypoint-initdb.d/001_init.sql
COPY backend/database/migrations/001_accounts.sql /docker-entrypoint-initdb.d/002_accounts.sql
COPY backend/database/migrations/004_admin_webauthn.sql /docker-entrypoint-initdb.d/003_admin_webauthn.sql
COPY backend/database/migrations/005_session_role.sql /docker-entrypoint-initdb.d/004_session_role.sql
COPY backend/database/migrations/006_passkey_setup_session.sql /docker-entrypoint-initdb.d/005_passkey_setup_session.sql
COPY backend/database/migrations/007_account_administration.sql /docker-entrypoint-initdb.d/006_account_administration.sql
COPY backend/database/migrations/002_concert_ownership.sql /docker-entrypoint-initdb.d/007_concert_ownership.sql
COPY backend/database/migrations/008_passkey_recovery.sql /docker-entrypoint-initdb.d/008_passkey_recovery.sql
COPY backend/database/migrations/009_sensitive_confirmation.sql /docker-entrypoint-initdb.d/009_sensitive_confirmation.sql
COPY backend/database/migrations/010_auth_cleanup_indexes.sql /docker-entrypoint-initdb.d/010_auth_cleanup_indexes.sql
COPY backend/database/migrations/011_shared_auth_limits.sql /docker-entrypoint-initdb.d/011_shared_auth_limits.sql
COPY backend/database/migrations/012_totp_and_trusted_devices.sql /docker-entrypoint-initdb.d/012_totp_and_trusted_devices.sql
COPY backend/database/migrations/013_user_profiles.sql /docker-entrypoint-initdb.d/013_user_profiles.sql
COPY backend/database/migrations/014_concert_sharing.sql /docker-entrypoint-initdb.d/014_concert_sharing.sql
COPY deploy/server/limit-db-runtime.sh /docker-entrypoint-initdb.d/099_limit_runtime.sh
