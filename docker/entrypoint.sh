#!/bin/sh
set -e
echo "REDGUN: migrasyon..."
npx tsx scripts/migrate.mts
echo "REDGUN: seed..."
npx tsx scripts/seed.mts
npx tsx scripts/bootstrap-kb.mts
exec "$@"
