# TEMİZ public website

A separate, multilingual public website and business portal for TEMİZ.

## Routes
- `/` — project mission, app workflow, impact, partners
- `/business.html` — business account, application and TEMİZ Market offer management

## Stack
- Cloudflare Worker + static assets
- Existing TEMİZ Supabase Auth and `eco-api` endpoints
- Separate HttpOnly Secure cookies for this site; access and refresh tokens are never exposed to browser JavaScript
- Turkish default, English and Russian translations

## Deployment
The repository is private. In GitHub → Settings → Secrets and variables → Actions, add:
- `CLOUDFLARE_API_TOKEN` — Cloudflare API token with permission to deploy Workers and edit Worker secrets
- `TEMIZ_SUPABASE_PUBLISHABLE_KEY` — the Supabase project's publishable key (`sb_publishable_...`), not the service-role key

The Cloudflare account ID and Worker name are configured in `wrangler.toml`. The workflow runs smoke checks on every push to `main`; deployment is skipped safely until both secrets exist.

## Business workflow
1. Business user creates an account or signs in.
2. If required, the user completes the TEMİZ profile.
3. Business application is submitted using the existing authenticated `POST /partner` API and enters pending review.
4. Admin approves the partner in the existing TEMİZ admin panel.
5. Approved partner creates products/rewards using the existing `POST /offer` API. Products appear in the existing TEMİZ Market catalogue.

## Current scope
The existing partner schema supports business name, city and approval status. Additional legal/contact fields, application documents, and a dedicated website-side admin console are future enhancements. Do not store tax IDs or sensitive documents until retention and access rules are defined.
