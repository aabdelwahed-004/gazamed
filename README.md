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
| 2. REST API (CRUD) | 6 endpoints incl. `GET`, `POST`, `PUT`, `DELETE` on `/api/medicines` |
| 3. Compute | **Azure Functions** (serverless, Node.js 20) managed by Static Web Apps |
| 4. Data (≥ 50 records) | **Azure Cosmos DB for NoSQL** (free tier), **71** sample records |
| 5. Security | HTTPS everywhere (free TLS); sign-in with GitHub; only role `pharmacist` can POST/PUT/DELETE — enforced by SWA route rules **and** re-checked inside the API |
| 6. Cloud feature | **Automatic backup**: Cosmos DB continuous backup (7-day point-in-time restore). Bonus: Functions scale automatically |
| 7. Monitoring & cost | Budget alert in Azure Cost Management + screenshots of Cost analysis / Metrics |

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

## Project structure

```
frontend/                 Static site (deployed to Azure Static Web Apps)
  index.html, app.js        Patient search page
  pharmacist/               Pharmacist dashboard (sign-in required)
  common.js, app.css        Shared helpers / styles
  sw.js, manifest.json      Offline app shell
  staticwebapp.config.json  Route security rules, headers, runtime
api/                      Azure Functions (Node.js v4 programming model)
  src/functions/medicines.js  HTTP triggers (routes)
  src/lib/handlers.js         API logic (framework-independent, unit-tested)
  src/lib/cosmosRepo.js       Cosmos DB data access
  src/lib/memoryRepo.js       In-memory store for tests / local demo
  src/lib/validate.js, auth.js, text.js
  data/medicines.json         71 sample records
  test/                       Unit tests (node --test)
seed/
  generate.js               Regenerates the sample data
  upload.js                 Creates DB/container and uploads the data to Cosmos DB
infra/deploy.sh           Creates all Azure resources with the Azure CLI
.github/workflows/        CI/CD: test, then deploy on every push to main
dev-server.js             Zero-dependency local demo server
docs/architecture.svg/png Architecture diagram
```

## API

Base URL: `https://<your-app>.azurestaticapps.net/api`

| Method | Path | Who | Description |
|---|---|---|---|
| GET | `/medicines?q=&neighborhood=&status=` | anyone | Search. `q` = medicine name (Arabic/English/brand); `status` = `available` \| `limited` \| `out` |
| GET | `/medicines/{id}` | anyone | One entry |
| POST | `/medicines` | pharmacist | Add an entry |
| PUT | `/medicines/{id}` | pharmacist | Update (partial), e.g. `{"status":"out"}` |
| DELETE | `/medicines/{id}` | pharmacist | Delete an entry |
| GET | `/neighborhoods` | anyone | List of areas for the filter |

Example:
```bash
curl "https://<your-app>.azurestaticapps.net/api/medicines?q=insulin&status=available"
```
```json
{ "count": 3, "items": [ { "id": "rec-032", "medicineName": "Insulin Glargine",
  "medicineNameAr": "أنسولين طويل المفعول", "strength": "100 IU/ml",
  "pharmacyName": "صيدلية السلام (تجريبية)", "neighborhood": "النصيرات",
  "phone": "059-000-0006", "status": "available", "updatedAt": "2026-12-16T07:00:00.000Z" } ] }
```
Writes without sign-in return `401`; signed-in users without the role get `403`;
invalid data returns `400` with a list of problems.

## Run it locally

### Option A — quickest (Node.js 20+ only, nothing to install)
```bash
node dev-server.js          # http://localhost:4280
cd api && npm test          # 11 unit tests
```
The dev server uses the same API code with an in-memory copy of the sample data and
signs you in as a pharmacist automatically (`DEV_ROLE=none node dev-server.js` to test
a signed-in user without the role).

### Option B — exactly like Azure (SWA CLI + Functions Core Tools)
```bash
npm install -g @azure/static-web-apps-cli azure-functions-core-tools@4
cd api && npm install && cp local.settings.example.json local.settings.json && cd ..
swa start frontend --api-location api
```
Open http://localhost:4280. The SWA CLI shows a fake sign-in page: type any user name and
add the role `pharmacist` to test the dashboard. Set `USE_MEMORY_DB` to `false` and fill
`COSMOS_CONNECTION_STRING` in `api/local.settings.json` to use your real Cosmos DB.

## Deploy to Azure (free tiers)

Requirements: an Azure subscription (Azure for Students works), the
[Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli), a GitHub repo with this code.

1. **Create the resources**
   ```bash
   az login
   ./infra/deploy.sh
   ```
   This creates a resource group, a Cosmos DB account (free tier, continuous backup),
   the database/container, and a Static Web App (Free), and stores the connection string
   as an app setting. *If your student subscription only allows some regions, run
   `LOCATION=<allowed-region> ./infra/deploy.sh`.*
   Note: only **one** free-tier Cosmos DB account is allowed per subscription.

2. **Upload the sample data**
   ```bash
   cd api && npm install
   COSMOS_CONNECTION_STRING='<printed by the script>' node ../seed/upload.js
   ```

3. **Connect GitHub** — add the secret `AZURE_STATIC_WEB_APPS_API_TOKEN`
   (value from `az staticwebapp secrets list -n <swa> -g rg-gazamed --query properties.apiKey -o tsv`)
   under *Settings → Secrets and variables → Actions*, then push to `main`.
   The workflow runs the tests and deploys the site + API.

4. **Give pharmacists access** (role-based access control)
   ```bash
   az staticwebapp users invite -n <swa> -g rg-gazamed \
     --authentication-provider GitHub --user-details <github-username> \
     --roles pharmacist --domain <your-app>.azurestaticapps.net \
     --invitation-expiration-in-hours 168
   ```
   Or in the portal: Static Web App → *Role management* → *Invite*.

5. **Budget alert** — Portal → *Cost Management + Billing* → *Budgets* → *Add*:
   monthly budget (e.g. $5), alerts at 50 %, 80 % and 100 % to your email.
   For the report, screenshot *Cost Management → Cost analysis*, and the *Metrics*
   pages of the Static Web App and the Cosmos DB account.

6. **Clean up after grading** (course rule: no unused resources)
   ```bash
   az group delete -n rg-gazamed --yes
   ```

## Security and privacy summary
- HTTPS only; Cosmos DB requires TLS 1.2 and encrypts data at rest.
- Authentication by the platform (GitHub OAuth) — the app never handles passwords.
- Authorization in two layers: SWA route rules + role check in every write handler.
- Input validation (allowed fields, lengths, status values) on every write.
- Secrets live in app settings, never in the code (`local.settings.json` is git-ignored).
- Security headers: strict Content-Security-Policy, `X-Frame-Options: DENY`, `nosniff`.
- No patient data is stored at all — searches are anonymous.

## Known limitations / future work
- Any pharmacist can edit any pharmacy's entries; next step is linking each account to one `pharmacyId`.
- Pharmacies are taken from existing data; an admin screen to add pharmacies is future work.
- No push/SMS alerts yet (e.g. "insulin is back in Nuseirat") — Azure Communication Services could add SMS.
- Search uses `CONTAINS`; for thousands of entries Azure AI Search would be better.

## Credits
Code written by the project team. Libraries: `@azure/functions`, `@azure/cosmos` (MIT, Microsoft).
