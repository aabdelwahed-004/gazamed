#!/usr/bin/env bash
# Creates all GazaMed resources on Azure with the Azure CLI.
# Requirements: Azure CLI (az) logged in with `az login`, and the
# "Azure for Students" (or any) subscription selected.
#
#   chmod +x infra/deploy.sh
#   ./infra/deploy.sh
#
# Everything uses free tiers: Cosmos DB free tier + Static Web Apps Free.
set -euo pipefail

# ---- settings (change the suffix so names are unique) ----
SUFFIX="${SUFFIX:-ucas$RANDOM}"
RG="rg-gazamed"
LOCATION="${LOCATION:-westeurope}"    # SWA regions: westeurope, eastus2, centralus, westus2, eastasia
COSMOS="cosmos-gazamed-$SUFFIX"
SWA="swa-gazamed-$SUFFIX"
DB="gazamed"
CONTAINER="medicines"

echo "==> Resource group $RG ($LOCATION)"
az group create -n "$RG" -l "$LOCATION" -o none

echo "==> Cosmos DB account $COSMOS (free tier, continuous 7-day backup = automatic backup)"
az cosmosdb create -n "$COSMOS" -g "$RG" \
  --locations regionName="$LOCATION" failoverPriority=0 isZoneRedundant=false \
  --enable-free-tier true \
  --default-consistency-level Session \
  --backup-policy-type Continuous --continuous-tier Continuous7Days \
  --minimal-tls-version Tls12 \
  -o none

echo "==> Database + container (400 RU/s shared, inside the free 1000 RU/s)"
az cosmosdb sql database create -a "$COSMOS" -g "$RG" -n "$DB" --throughput 400 -o none
az cosmosdb sql container create -a "$COSMOS" -g "$RG" -d "$DB" -n "$CONTAINER" \
  --partition-key-path /pharmacyId -o none

CONN=$(az cosmosdb keys list -n "$COSMOS" -g "$RG" --type connection-strings \
  --query "connectionStrings[0].connectionString" -o tsv)

echo "==> Static Web App $SWA (Free plan, HTTPS + built-in auth + managed Functions API)"
az staticwebapp create -n "$SWA" -g "$RG" -l "$LOCATION" --sku Free -o none

az staticwebapp appsettings set -n "$SWA" -g "$RG" --setting-names \
  COSMOS_CONNECTION_STRING="$CONN" COSMOS_DATABASE="$DB" COSMOS_CONTAINER="$CONTAINER" -o none

HOST=$(az staticwebapp show -n "$SWA" -g "$RG" --query defaultHostname -o tsv)

cat <<EOF

================ DONE ================
Site URL:            https://$HOST

Next steps:
1) Upload the sample data:
     cd api && npm install
     COSMOS_CONNECTION_STRING='$CONN' node ../seed/upload.js

2) In GitHub → repo → Settings → Secrets and variables → Actions, add:
     Name:  AZURE_STATIC_WEB_APPS_API_TOKEN
     Value: (run this to print it)  az staticwebapp secrets list -n $SWA -g $RG --query properties.apiKey -o tsv
   Then push to main — the workflow in .github/workflows deploys the site and API.

3) Give a pharmacist account the "pharmacist" role (GitHub username):
     az staticwebapp users invite -n $SWA -g $RG \\
       --authentication-provider GitHub --user-details <github-username> \\
       --roles pharmacist --domain $HOST --invitation-expiration-in-hours 168
   Open the invitation link it prints while signed in to that GitHub account.

4) Create the budget alert in the portal (Cost Management → Budgets), see README.

Keep the connection string secret. Do not commit it to GitHub.
EOF
