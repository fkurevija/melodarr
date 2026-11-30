# Contributing to Melodarr

Contributions are welcome. Here is how to get started.

## Prerequisites

- Node.js 20
- Docker and Docker Compose
- A Lidarr instance for submitting requests
- Optional: a Jellyfin instance for shared-user login

## Development Workflow

1. Fork this repository and clone your fork.
2. Create a feature branch from `main`:
   ```bash
   git checkout -b feature/your-feature
   ```
3. Install dependencies:
   ```bash
   npm install
   ```
4. Start local PostgreSQL and Redis:
   ```bash
   docker compose -f docker-compose.local.yml up -d db redis
   ```
5. Copy `.env.local`, generate the Prisma client, and start the dev server:
   ```bash
   cp .env.example .env.local
   npm run prisma:generate
   npm run dev
   ```
6. Run the checks:
   ```bash
   npm run lint        # ESLint
   npm test            # Vitest unit tests
   npm test:e2e        # Playwright end-to-end tests
   npm run verify      # Project verification script
   ```
7. Commit and push to your fork, then open a pull request against `main`.

## Commit Style

Use conventional commit prefixes where helpful:
- `fix:` — bug fixes
- `feat:` — new features
- `docs:` — documentation changes
- `refactor:` — code restructure without behavior change
- `test:` — adding or updating tests

## Review

All pull requests are reviewed and merged by the maintainer. CI runs on every push and PR; all checks must pass before merge.
