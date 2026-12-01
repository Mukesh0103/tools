#!/usr/bin/env sh
# Starts the local Postgres 17 that .env.example points at.
# Uses Docker Compose when it's installed, otherwise plain `docker`, reusing the
# `worklog-db` container if it already exists.
set -eu
cd "$(dirname "$0")/.."

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker isn't installed. Install Docker Desktop, Colima or OrbStack, or point DATABASE_URL at any Postgres 17." >&2
  exit 1
fi

if docker compose version >/dev/null 2>&1; then
  exec docker compose up -d --wait db
fi

if docker container inspect worklog-db >/dev/null 2>&1; then
  echo "Starting the existing worklog-db container (no Docker Compose found)."
  docker start worklog-db >/dev/null
else
  echo "Creating the worklog-db container (no Docker Compose found)."
  docker run -d --name worklog-db --restart unless-stopped \
    -e POSTGRES_USER=worklog -e POSTGRES_PASSWORD=worklog -e POSTGRES_DB=worklog \
    -p 5432:5432 -v worklog-db:/var/lib/postgresql/data postgres:17-alpine >/dev/null
fi

printf "Waiting for Postgres"
for _ in $(seq 1 30); do
  if docker exec worklog-db pg_isready -U worklog >/dev/null 2>&1; then
    echo " ready."
    exit 0
  fi
  printf "."
  sleep 1
done
echo " timed out. Check: docker logs worklog-db" >&2
exit 1
