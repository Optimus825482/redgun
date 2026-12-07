#!/bin/sh
set -e
echo "REDGUN: migrasyon çalışıyor..."
npx tsx scripts/migrate.mts
echo "REDGUN: seed çalışıyor..."
npx tsx scripts/seed.mts
exec "$@"
