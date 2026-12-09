#!/bin/sh
# Runs as a separate process during MariaDB initialization or by docker compose exec.
set -eu

for identifier in "${MARIADB_DATABASE:?}" "${MARIADB_USER:?}"; do
    case "$identifier" in
        ''|*[!a-zA-Z0-9_]*) echo 'Use letters, digits or underscores for the database and runtime account.' >&2; exit 1 ;;
    esac
done
case "$MARIADB_USER" in
    root|mysql|mariadb.sys) echo 'Configure a dedicated application account.' >&2; exit 1 ;;
esac

MYSQL_PWD="${MARIADB_ROOT_PASSWORD:?}" mariadb --protocol=socket -u root <<SQL
REVOKE ALL PRIVILEGES, GRANT OPTION FROM '$MARIADB_USER'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON \`$MARIADB_DATABASE\`.* TO '$MARIADB_USER'@'%';
SQL
