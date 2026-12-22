# GazaMed — Gaza Chronic Medicine Finder

A light, mobile-first cloud web app that lets patients with chronic illnesses in Gaza
(diabetes, hypertension, heart disease…) check **which pharmacy has their medicine before
they travel**, and lets pharmacists update stock with one click.

> UCAS — Cloud Computing course project. All pharmacies, phone numbers and stock data
> in this repository are **fictional sample data**. No real personal data is collected.

![Architecture](docs/architecture.png)

## How it meets the course requirements

| Requirement | How GazaMed does it |
|---|---|
| 1. Mobile web UI | `frontend/` — plain HTML/CSS/JS, Arabic RTL, ≈ 20 KB total, no frameworks or web fonts |
| 2. REST API (CRUD) | 7 endpoints incl. `GET`, `POST`, `PUT`, `DELETE` on `/api/medicines` |
| 3. Compute | **Azure Functions** on the Consumption plan (serverless, Node.js 22). The same Function App serves the website and the API |
| 4. Data (≥ 50 records) | **Azure Cosmos DB for NoSQL** (free tier), **71** sample records |
| 5. Security | HTTPS only; **Sign in with Google** through Azure **App Service Authentication** (the app never stores passwords); only Google accounts whose email is in `PHARMACIST_USERS` can POST/PUT/DELETE (checked in the API) |
| 6. Cloud feature | **Automatic backup**: Cosmos DB continuous backup (7-day point-in-time restore). Bonus: Functions scale out automatically |
| 7. Monitoring & cost | Budget alert in Azure Cost Management + screenshots of Cost analysis / Application Insights |

> **Region note.** Our Azure for Students subscription only allows five regions
> (Germany West Central, Spain Central, Denmark East, Belgium Central, India South Central).
> Azure Static Web Apps is not offered in any of them, so the site is served by the
> Function App itself, in **Germany West Central** (closest allowed region to Gaza).
> To list the regions your own subscription allows:
> `az policy assignment list --disable-scope-strict-match --query "[].parameters.listOfAllowedLocations.value" -o json`

### Designed for Gaza's conditions
- **Small data:** results return only the fields the phone shows; the whole site is ~20 KB.
- **Weak connections:** requests time out after 12 s instead of hanging; last results are
  kept on the phone and shown with a clear "saved X minutes ago" warning when offline.
- **Power cuts / offline:** a service worker caches the app shell, so the page still opens.
- **Search tolerant to spelling:** Arabic search ignores hamza/taa-marbuta differences
  (`انسولين` finds `أنسولين`), and English or brand names work too.
- **Freshness is visible:** every entry shows "last updated" so people can judge it.

### Why serverless (compute choice)
Traffic is bursty (many searches when a shipment arrives, almost none at night). Functions
cost nothing while idle, scale out automatically during peaks, and need no server patching —
a VM would cost money 24/7 and need maintenance; a container would need more setup for the same result.
Serving the small website from the same Function App keeps one HTTPS address, so there is
no CORS and the sign-in cookie works for both the pages and the API.

## Project structure

```
frontend/                 Website (copied into the Function App as public/ at deploy time)
  index.html, app.js        Patient search page
  pharmacist/               Pharmacist dashboard (sign-in required)
  common.js, app.css        Shared helpers / styles
  sw.js, manifest.json      Offline app shell
api/                      Azure Function App (Node.js v4 programming model)
  host.json                 routePrefix "" so one app serves /api/* and the website
  src/functions/medicines.js  API routes
  src/functions/site.js       Serves the website files + security headers
  src/lib/handlers.js         API logic (framework-independent, unit-tested)
  src/lib/auth.js             Reads the signed-in user from Azure authentication
  src/lib/cosmosRepo.js       Cosmos DB data access
  src/lib/memoryRepo.js       In-memory store for tests / local demo
  data/medicines.json         71 sample records
  test/                       Unit tests (node --test)
seed/                     generate.js (sample data) · upload.js (load into Cosmos DB)
infra/deploy.sh           Creates all Azure resources, loads the data, deploys the code
infra/setup-auth.sh       Turns on Google sign-in and sets the pharmacist emails
.github/workflows/        Runs the unit tests on every push
dev-server.js             Zero-dependency local demo server
docs/architecture.svg/png Architecture diagram
```

## API

Base URL: `https://<your-app>.azurewebsites.net/api`

| Method | Path | Who | Description |
|---|---|---|---|
| GET | `/medicines?q=&neighborhood=&status=` | anyone | Search. `q` = medicine name (Arabic/English/brand); `status` = `available` \| `limited` \| `out` |
| GET | `/medicines/{id}` | anyone | One entry |
| POST | `/medicines` | pharmacist | Add an entry |
| PUT | `/medicines/{id}` | pharmacist | Update (partial), e.g. `{"status":"out"}` |
| DELETE | `/medicines/{id}` | pharmacist | Delete an entry |
| GET | `/neighborhoods` | anyone | List of areas for the filter |
| GET | `/me` | signed-in | Current user and roles (used by the pharmacist page) |

Example:
```bash
curl "https://<your-app>.azurewebsites.net/api/medicines?q=insulin&status=available"
```
```json
{ "count": 3, "items": [ { "id": "rec-032", "medicineName": "Insulin Glargine",
  "medicineNameAr": "أنسولين طويل المفعول", "strength": "100 IU/ml",
  "pharmacyName": "صيدلية السلام (تجريبية)", "neighborhood": "النصيرات",
  "phone": "059-000-0006", "status": "available", "updatedAt": "2026-12-16T07:00:00.000Z" } ] }
```
Writes without sign-in return `401`; signed-in users whose email is not in `PHARMACIST_USERS` get `403`;
invalid data returns `400` with a list of problems.

## Run it locally

### Option A — quickest (Node.js 20+ only, nothing to install)
```bash
node dev-server.js          # http://localhost:4280
cd api && npm test          # 16 unit tests
```
The dev server uses the same API code with an in-memory copy of the sample data and
signs you in as a pharmacist automatically (`DEV_ROLE=none node dev-server.js` to test
a signed-in user without the role).

### Option B — the real Functions runtime
```bash
npm install -g azure-functions-core-tools@4
cd api && npm install && cp local.settings.example.json local.settings.json
cp -r ../frontend public && func start          # http://localhost:7071
```

## Deploy to Azure (free tiers)

Everything runs from **Azure Cloud Shell** (portal.azure.com → `>_` → Bash), so nothing
needs to be installed on your computer.

1. **Create everything and deploy**
   ```bash
   git clone https://github.com/<you>/gazamed.git && cd gazamed
   ./infra/deploy.sh
   ```
   The script registers the needed Azure services, then creates the resource group, the
   Cosmos DB account (free tier, continuous backup), database and container, a storage
   account and the Function App; uploads the 71 sample records; and deploys the website + API.
   It prints the public link at the end. Run it again any time to redeploy new code.
   Use `LOCATION=<allowed-region> ./infra/deploy.sh` if Germany West Central is not allowed for you.
   Note: only **one** free-tier Cosmos DB account is allowed per subscription.

2. **Pharmacist sign-in (Google)** — pharmacists sign in with their normal Google (Gmail)
   account, so nobody needs a new password. In the
   [Google Cloud Console](https://console.cloud.google.com/):
   - Create a project (e.g. `GazaMed`).
   - *Google Auth Platform → Branding*: app name `GazaMed`, your support email.
   - *Audience*: **External**, then **Publish app** (only basic sign-in scopes are used, so no review is needed).
   - *Clients → Create client*: type **Web application**, authorized redirect URI
     `https://<your-app>.azurewebsites.net/.auth/login/google/callback`.

   Then in Cloud Shell run `./infra/setup-auth.sh` and enter the Client ID, the client
   secret, and the pharmacists' emails. A pharmacist who signs in but is not on the list
   sees their email on the page, so the admin can add it:
   `az functionapp config appsettings set -n <app> -g rg-gazamed --settings PHARMACIST_USERS=a@gmail.com,b@gmail.com`

3. **Budget alert** — Portal → *Cost Management + Billing* → *Budgets* → *Add*:
   monthly budget (e.g. $5), alerts at 50 %, 80 % and 100 % to your email.
   For the report, screenshot *Cost Management → Cost analysis*, and the
   *Application Insights* and Cosmos DB *Metrics* pages.

4. **Clean up after grading** (course rule: no unused resources)
   ```bash
   az group delete -n rg-gazamed --yes
   ```

## Security and privacy summary
- HTTPS only; Cosmos DB requires TLS 1.2 and encrypts data at rest.
- Authentication by the platform (Azure App Service Authentication + Google sign-in) — the app never stores or sees passwords, and Google provides account recovery and 2-step verification. Azure strips any identity header sent by the browser, so users cannot fake one.
- Authorization: every write handler checks that the user's **verified** Google email is in the `PHARMACIST_USERS` list. The display name is never used for permissions, because anyone can change it.
- Why Google and not GitHub: we first used GitHub sign-in, but most pharmacists have no GitHub account, while almost all have a Gmail account on their Android phone.
- Input validation (allowed fields, lengths, status values) on every write.
- Secrets live in app settings, never in the code (`local.settings.json` is git-ignored).
- Security headers: strict Content-Security-Policy, HSTS, `X-Frame-Options: DENY`, `nosniff`.
- No patient data is stored at all — searches are anonymous.

## Known limitations / future work
- Any pharmacist can edit any pharmacy's entries; next step is linking each account to one `pharmacyId`.
- Pharmacies are taken from existing data; an admin screen to add pharmacies is future work.
- No push/SMS alerts yet (e.g. "insulin is back in Nuseirat") — Azure Communication Services could add SMS.
- Search uses `CONTAINS`; for thousands of entries Azure AI Search would be better.
- On the Consumption plan the first request after a quiet period is slow (cold start, ~10 s).

## Credits
Code written by the project team. Libraries: `@azure/functions`, `@azure/cosmos` (MIT, Microsoft).
