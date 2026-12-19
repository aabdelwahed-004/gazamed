#!/usr/bin/env bash
# Turns on "Sign in with GitHub" (Azure App Service Authentication) for the
# Function App and sets which GitHub accounts are pharmacists.
#
# Before running: create a GitHub OAuth App (GitHub → Settings →
# Developer settings → OAuth Apps → New OAuth App) with
#   Homepage URL:               https://<your-app>.azurewebsites.net
#   Authorization callback URL: https://<your-app>.azurewebsites.net/.auth/login/github/callback
#
#   ./infra/setup-auth.sh
set -euo pipefail

RG="${RG:-rg-gazamed}"
FUNC=$(az functionapp list -g "$RG" --query "[0].name" -o tsv)
HOST=$(az functionapp show -n "$FUNC" -g "$RG" --query defaultHostName -o tsv)

echo "Function App: $FUNC"
echo "Callback URL to put in the GitHub OAuth App:"
echo "  https://$HOST/.auth/login/github/callback"
echo

read -rp "GitHub OAuth App Client ID: " CLIENT_ID
read -rsp "GitHub OAuth App Client secret (hidden): " CLIENT_SECRET; echo
read -rp "Pharmacist GitHub usernames (comma-separated): " USERS

# Anyone can view the site; sign-in is only needed for the pharmacist page.
az webapp auth update -n "$FUNC" -g "$RG" --enabled true \
  --unauthenticated-client-action AllowAnonymous -o none
az webapp auth github update -n "$FUNC" -g "$RG" \
  --client-id "$CLIENT_ID" --client-secret "$CLIENT_SECRET" --yes -o none
az functionapp config appsettings set -n "$FUNC" -g "$RG" \
  --settings PHARMACIST_USERS="$USERS" -o none

echo
echo "Done. Open https://$HOST/pharmacist/ and sign in with GitHub."
echo "To change pharmacists later:"
echo "  az functionapp config appsettings set -n $FUNC -g $RG --settings PHARMACIST_USERS=user1,user2"
