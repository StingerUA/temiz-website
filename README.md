# TEMİZ — Public Website

A standalone multilingual public website and business partner portal for the TEMİZ environmental impact platform.

## Languages
- Turkish (default)
- English
- Russian

## Planned areas
- Project mission and services
- Environmental impact statistics
- Partnerships and collaboration
- Business partner registration and application portal
- Approved partner product management for the existing TEMİZ marketplace

## Architecture
- Separate Cloudflare Worker deployment
- Shared Supabase project with the TEMİZ app
- No direct access to service-role credentials from the browser
- Business applications and product publishing must be authorized server-side

## Status
Initial project scaffold in progress.
