#!/bin/sh
# Aplica migrações e seed fictício. Sem banco configurado (primeiro deploy), apenas avisa.
set -e
if [ -z "$DATABASE_URL" ] && [ -z "$POSTGRES_URL" ] && [ ! -f .env ]; then
  echo "Sem banco configurado: pulando migrações e seed."
  exit 0
fi
pnpm db:migrate
pnpm db:seed
