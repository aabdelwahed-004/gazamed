#!/usr/bin/env bash
# Turns on "Sign in with Google" (Azure App Service Authentication) for the
# Function App and sets which Google accounts (emails) are pharmacists.
#
# Before running: create a Google OAuth client (see README, "Pharmacist sign-in"):
#   Google Cloud Console → Google Auth Platform → Clients → Create client
#   Type: Web application
#   Authorized redirect URI: https://<your-app>.azurewebsites.net/.auth/login/google/callback
#
#   ./infra/setup-auth.sh
set -euo pipefail

RG="${RG:-rg-gazamed}"
FUNC=$(az functionapp list -g "$RG" --query "[0].name" -o tsv)
HOST=$(az functionapp show -n "$FUNC" -g "$RG" --query defaultHostName -o tsv)

echo "Function App: $FUNC"
echo "Redirect URI to put in the Google OAuth client:"
echo "  https://$HOST/.auth/login/google/callback"
echo

read -rp "Google Client ID (ends with .apps.googleusercontent.com): " CLIENT_ID
read -rsp "Google Client secret (hidden): " CLIENT_SECRET; echo
read -rp "Pharmacist emails (comma-separated): " USERS

# The sign-in commands come from the "authV2" Azure CLI extension.
az extension add --name authV2 --upgrade --yes -o none 2>/dev/null || az extension add --name authV2 --yes -o none

# New apps start on the old auth settings format (v1); move them to v2 once.
az webapp auth config-version upgrade -n "$FUNC" -g "$RG" -o none 2>/dev/null || true

# Anyone can view the site; sign-in is only needed for the pharmacist page.
az webapp auth update -n "$FUNC" -g "$RG" --enabled true \
  --unauthenticated-client-action AllowAnonymous -o none
az webapp auth google update -n "$FUNC" -g "$RG" \
  --client-id "$CLIENT_ID" --client-secret "$CLIENT_SECRET" --yes -o none
az functionapp config appsettings set -n "$FUNC" -g "$RG" \
  --settings PHARMACIST_USERS="$USERS" -o none

echo
echo "Done. Open https://$HOST/pharmacist/ and sign in with Google."
echo "To change pharmacists later (emails, comma-separated):"
echo "  az functionapp config appsettings set -n $FUNC -g $RG --settings PHARMACIST_USERS=a@gmail.com,b@gmail.com"
