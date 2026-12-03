# PRAMANA

PRAMANA is a clinical-trial operations dashboard concept for the Smart India Hackathon 2026. It brings study oversight, ethics milestones, pharmacovigilance intake, reporting clocks, and a verifiable activity trail into one demonstration workspace.

> **Demonstration only.** All included records are synthetic. In demo mode, the role picker only simulates a role. Firebase mode verifies sign-in and role claims, but this repository is not validated for clinical, regulatory, or safety decision-making. Do not enter participant or real trial data.

## What works in this demo

- Portfolio KPIs, study progress, deadlines, and exception alerts
- Ethics status updates recorded in the activity log
- AE/SAE intake with required field validation and a visible reporting clock
- Closing an open safety event with an audit entry
- Sequential SHA-256 hash-chain verification for the activity log
- Persistent SQLite storage that is not cleared on server startup
- Explicit demo seeding, API health feedback, and responsive role-specific dashboards
- Firebase Google sign-in mode, API token verification, role checks, and organization-scoped study, safety, and audit reads

The dashboard contains illustrative trend charts. They are not reconstructed from validated source records. Reporting windows are examples in this prototype and must not be used to make real reporting decisions.

## Run the demo locally

Requirements: Node.js 20.19+ or 22.12+ and npm.

1. In one terminal:

   ```sh
   cd backend
   npm install
   npm run demo
   ```

2. In a second terminal:

   ```sh
   cd frontend
   npm install
   npm run dev
   ```

3. Open the Vite URL (normally `http://localhost:5173`). The API health endpoint is `http://localhost:3001/api/health`.

The demo uses `backend/database.sqlite` and keeps records between restarts. To start with fresh synthetic data, stop the server and remove that local database file manually. In a non-demo run (`npm start`), synthetic records are not seeded.

For a static Vercel demo, leave `VITE_DEMO_MODE` enabled and omit `VITE_API_URL`. The deployed frontend then uses a synthetic browser-local data store so the dashboards and demo workflows work without a separately hosted API. Changes stay in that browser and are not shared or backed up. For a persistent multi-user deployment, host the backend with durable storage and set `VITE_API_URL` to its HTTPS API origin.

On first startup with an older prototype database, the backend adds missing coding and organization columns in place. Demo mode assigns legacy rows to the synthetic `aiia-demo` organization. Existing audit entries are then chained from their stored text; this migration establishes hash verification from that point onward and does not prove the historical entries were unchanged before migration.

## Configuration

Vite reads `frontend/.env` automatically; copy `frontend/.env.example` to `frontend/.env`. Backend environment variables are listed in `backend/.env.example`; export them in your shell before starting Node. `CORS_ORIGIN` is a comma-separated allowlist; set it to the exact frontend origin(s) used by your deployment.

## Product walkthrough

1. Start on **Portfolio & KPIs** to review synthetic study progress and alerts.
2. Select **Ethics Committee** to change an ethics status; inspect the recorded action under **Audit Trail**.
3. Select **Pharmacovigilance Staff** to log a synthetic AE or SAE, see its countdown, and close the case.
4. Select **Principal Investigator** and run **Verify Integrity** to validate the stored hash chain.

## Architecture

- `frontend/`: React 19 + Vite dashboard and visual analytics
- `backend/`: Express 5 JSON API
- `backend/database.js`: SQLite schema, optional demo seed, and hash-chain append logic
- `backend/server.js`: study, safety-event, audit, and health endpoints

## Before any real-world pilot

This prototype is not market-ready for handling clinical trial records. A real pilot still needs sponsor/site-level authorization inside each organization, a managed and backed-up database; encryption, retention, recovery, and incident procedures; controlled corrections and audit review; validated intended workflows and evidence; security and accessibility review; and qualified clinical, regulatory, and privacy review. The team must also choose and validate a specific buyer and workflow with intended users. See [MARKET_READINESS.md](MARKET_READINESS.md) for the staged gap assessment and India-specific references.

### Firebase sign-in and role setup

The frontend supports Firebase Authentication with Google sign-in. To enable it:

1. Create a Firebase project, register a Web app, enable the Google provider, and add local/deployed frontend domains in Firebase Authentication settings.
2. Copy the Web app API key, auth domain, project ID, and app ID into `frontend/.env`; set `VITE_DEMO_MODE=false`.
3. Configure backend Application Default Credentials for the same project, set `FIREBASE_PROJECT_ID`, and set `DEMO_MODE=false`. Keep any service account file outside this repository.
4. Assign each account a role and organization with the trusted local admin command:

   ```sh
   cd backend
   node scripts/set-user-role.js <firebase-uid> "<role>" <organization-id>
   ```

   Supported role names are printed by the command. A user needs to refresh their Firebase ID token after a role change.

5. For a legacy database, assign unscoped records to one organization only after confirming the entire database belongs to it:

   ```sh
   node scripts/assign-legacy-organization.js <organization-id> --confirm-single-org
   ```

The API verifies Firebase ID tokens and checks role claims on protected routes. Study, linked safety-event, and audit reads are scoped to the token's `organizationId`; the browser cannot grant itself a role by changing request JSON. Demo mode deliberately bypasses Firebase and accepts a simulated role header, so it is only for synthetic local records. The role assignment command uses Firebase Admin credentials and should be run only by a trusted workspace administrator.

Firebase documentation: [Google sign-in for web](https://firebase.google.com/docs/auth/web/google-signin), [verify ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens), and [custom claims](https://firebase.google.com/docs/auth/admin/custom-claims).
