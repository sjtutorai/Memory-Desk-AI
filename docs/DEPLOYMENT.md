# Deployment & Hosting Guide

## 1. Production Build

```bash
npm install
npm run lint
npm run build
```

This outputs the optimized Vite client bundle to `dist/`. Express (`server.ts`) serves `dist/` automatically when `NODE_ENV=production`:
```bash
npm start
```

## 2. Hosting Topologies

### Option A: Single Container (Cloud Run / Railway / Render / Fly.io)
Package Node.js (`server.ts`), Python 3.11 (`/opt/hindsight-venv`), and `hindsight-api-slim[embedded-db]` together, or attach a managed PostgreSQL + `pgvector` database via `HINDSIGHT_API_DATABASE_URL`:
- `PORT=3000` (or platform-injected `PORT`)
- `NODE_ENV=production`
- `GEMINI_API_KEY=<server-secret>`
- Mount persistent storage at `/var/lib/hindsight/pg0` if using embedded `pg0`, or point `HINDSIGHT_API_URL` to a dedicated Hindsight deployment.

### Option B: Vercel / Edge Frontend + Dedicated Backend & Hindsight Service
1. Deploy the static React SPA (`npm run build` -> `dist/`) to Vercel, configuring API rewrites for `/api/*` to your Express backend URL.
2. Host the Express API (`server.ts`) and Hindsight server (`hindsight-api` backed by PostgreSQL + `pgvector`) on Cloud Run or Railway.
3. Set `HINDSIGHT_API_URL` and `HINDSIGHT_API_KEY` on the Express backend so it connects over HTTPS to your hosted Hindsight instance.

## 3. Firebase Configuration

1. Deploy security rules:
   ```bash
   firebase deploy --only firestore:rules
   ```
2. Ensure **Google** (and optionally **Email/Password**) sign-in methods are enabled in Firebase Console -> Authentication -> Sign-in method.
3. Add your production domain under Firebase Authentication -> Settings -> Authorized domains.
