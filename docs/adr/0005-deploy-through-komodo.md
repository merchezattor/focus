# 0005. Deploy our instance through Komodo

## Status

Accepted, 2026-12-20.

## Context

Our instance of Focus ran from a `docker compose up --build` in a checkout on the host. Agents that work on Focus need to deploy it, read its logs and run commands in its containers without a shell on the host. Komodo, the host's deploy tool, gives them that under their own keys.

## Decision

1. Komodo clones `main` and runs this repo's `docker-compose.yml` as the project `focus`. It kept the same database volume, port and public origin. What is deployed is what is merged.
2. A checkout on that host never runs the project `focus`. Two owners of one project would take the containers from each other.
3. The secrets are Komodo Variables, not a root `.env`.
4. `pnpm komodo:deploy` dumps the database, then asks Komodo to deploy and waits for the result. If the dump fails, nothing is deployed.
5. The stack has `auto_pull` off. Komodo's default is on, which can replace the Postgres image and restart the database on any deploy.
6. `docker-compose.yml` stays usable without Komodo. `CGROUP_PARENT` is optional and caps the stack where it is set.

## Consequences

- Anyone who can run commands in the containers can read the secrets and change the data, which is real. Accepted by the owner.
- A deploy started in Komodo itself takes no dump. Run `pnpm db:backup` first when the change has a migration.
- With `auto_pull` off, Postgres patch updates happen only when someone pulls the image on purpose.

## Alternatives rejected

- A separate stack for agents: two copies to keep in step.
- A dump inside Komodo's own deploy: Komodo would need somewhere on the host to write it.
