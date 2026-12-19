#!/usr/bin/env bash
# GazaMed — creates (or updates) everything on Azure and deploys the code.
# Run it in Azure Cloud Shell (Bash) from the repo folder:
#
#   ./infra/deploy.sh
#
# Safe to run again: existing resources are kept, and the code is redeployed.
# Uses free tiers: Cosmos DB free tier + Functions Consumption plan.
set -euo pipefail
cd "$(dirname "$0")/.."

# ---- settings ----
LOCATION="${LOCATION:-germanywestcentral}"   # must be allowed by your subscription policy
RG="${RG:-rg-gazamed}"
# Same suffix on every run (taken from the subscription id) → names stay stable.
SUFFIX="${SUFFIX:-$(az account show --query id -o tsv | tr -d '-' | cut -c1-6)}"
COSMOS="cosmos-gazamed-$SUFFIX"
STORAGE="stgazamed$SUFFIX"
FUNC="func-gazamed-$SUFFIX"
DB="gazamed"
CONTAINER="medicines"

step() { echo; echo "==> $*"; }
exists() { "$@" >/dev/null 2>&1; }

step "Registering Azure services on the subscription (once)"
for ns in Microsoft.DocumentDB Microsoft.Web Microsoft.Storage Microsoft.Insights Microsoft.OperationalInsights; do
  az provider register --namespace "$ns" --wait -o none
done

step "Resource group $RG"
exists az group show -n "$RG" || az group create -n "$RG" -l "$LOCATION" -o none

step "Cosmos DB $COSMOS in $LOCATION (free tier + continuous 7-day backup) — takes 5-10 min"
if ! exists az cosmosdb show -n "$COSMOS" -g "$RG"; then
  az cosmosdb create -n "$COSMOS" -g "$RG" \
    --locations regionName="$LOCATION" failoverPriority=0 isZoneRedundant=false \
    --enable-free-tier true \
    --default-consistency-level Session \
    --backup-policy-type Continuous --continuous-tier Continuous7Days \
    --minimal-tls-version Tls12 -o none
fi

step "Database $DB + container $CONTAINER"
exists az cosmosdb sql database show -a "$COSMOS" -g "$RG" -n "$DB" ||
  az cosmosdb sql database create -a "$COSMOS" -g "$RG" -n "$DB" --throughput 400 -o none
exists az cosmosdb sql container show -a "$COSMOS" -g "$RG" -d "$DB" -n "$CONTAINER" ||
  az cosmosdb sql container create -a "$COSMOS" -g "$RG" -d "$DB" -n "$CONTAINER" \
    --partition-key-path /pharmacyId -o none

CONN=$(az cosmosdb keys list -n "$COSMOS" -g "$RG" --type connection-strings \
  --query "connectionStrings[0].connectionString" -o tsv)

step "Storage account $STORAGE (needed by Azure Functions)"
exists az storage account show -n "$STORAGE" -g "$RG" ||
  az storage account create -n "$STORAGE" -g "$RG" -l "$LOCATION" --sku Standard_LRS --kind StorageV2 \
    --https-only true --min-tls-version TLS1_2 --allow-blob-public-access false -o none

step "Function App $FUNC (serverless, scales automatically, HTTPS only)"
if ! exists az functionapp show -n "$FUNC" -g "$RG"; then
  if ! az functionapp create -n "$FUNC" -g "$RG" --storage-account "$STORAGE" \
        --consumption-plan-location "$LOCATION" --os-type Windows \
        --runtime node --runtime-version 22 --functions-version 4 -o none; then
    echo "   Consumption plan not available here — trying Flex Consumption"
    az functionapp create -n "$FUNC" -g "$RG" --storage-account "$STORAGE" \
      --flexconsumption-location "$LOCATION" --runtime node --runtime-version 22 -o none
  fi
fi
az functionapp update -n "$FUNC" -g "$RG" --set httpsOnly=true -o none

az functionapp config appsettings set -n "$FUNC" -g "$RG" -o none --settings \
  COSMOS_CONNECTION_STRING="$CONN" COSMOS_DATABASE="$DB" COSMOS_CONTAINER="$CONTAINER" \
  AzureWebJobsDisableHomepage=true

step "Installing packages"
(cd api && npm install --omit=dev --no-audit --no-fund --loglevel=error)

step "Uploading sample data to Cosmos DB"
COSMOS_CONNECTION_STRING="$CONN" node seed/upload.js

step "Packaging and deploying the code (website + API)"
BUILD=$(mktemp -d)
cp -r api/host.json api/package.json api/src api/data api/node_modules "$BUILD/"
cp -r frontend "$BUILD/public"
(cd "$BUILD" && zip -qr ../gazamed-package.zip .)
PKG="$(dirname "$BUILD")/gazamed-package.zip"
if ! az functionapp deployment source config-zip -n "$FUNC" -g "$RG" --src "$PKG" -o none; then
  echo "   Retrying after enabling deployment credentials"
  az resource update -g "$RG" --namespace Microsoft.Web --resource-type basicPublishingCredentialsPolicies \
    --parent "sites/$FUNC" --name scm --set properties.allow=true -o none
  az functionapp deployment source config-zip -n "$FUNC" -g "$RG" --src "$PKG" -o none
fi
rm -rf "$BUILD" "$PKG"

HOST=$(az functionapp show -n "$FUNC" -g "$RG" --query defaultHostName -o tsv)
cat <<EOF

================ DONE ================
Website:  https://$HOST
API test: https://$HOST/api/medicines?q=insulin

(The first visit can take ~10-20 seconds while the serverless app wakes up.)

Next: enable pharmacist sign-in with ./infra/setup-auth.sh  (see README)
EOF
