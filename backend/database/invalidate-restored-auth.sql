-- Run on a restored database before starting any application container.
START TRANSACTION;
DELETE FROM UserSessions;
DELETE FROM TrustedDevices;
DELETE FROM AdminMfaChallenges;
DELETE FROM AccountActionTokens;
DELETE FROM PasskeyRecoveryCodes;
DELETE FROM AuthAttemptLimits;
DELETE FROM TotpCredentials WHERE last_counter IS NULL;
COMMIT;
