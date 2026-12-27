#!/bin/sh
set -e

# Fail at start, not on the first encrypted write. Other commands (password reset) do not need the key.
case "$1" in
  *next)
    if [ -z "$APP_KEY" ] && [ -z "$ALLOW_LOCAL_KEY" ]; then
      echo "Falta a variável APP_KEY. Gera uma com: openssl rand -base64 32" >&2
      exit 1
    fi ;;
esac

mkdir -p /app/data /app/.next/cache
chown -R "$PUID:$PGID" /app/data /app/.next/cache
export HOME=/tmp
exec setpriv --reuid="$PUID" --regid="$PGID" --clear-groups "$@"
