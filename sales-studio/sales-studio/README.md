# Sales Studio (Next.js)

Next.js version of the ENV-MIS/SALES dashboard, reading from Supabase. Tabs: Overview, Parties, Products, Year comparison, Goods return (shown only if a goods-return table exists) and **Business health** (new: finds problems in your data).

## Deploy to Vercel
1. Put this folder in a GitHub repo (new repo, or replace the contents of ENV-MIS/SALES on a branch).
2. vercel.com -> Add New -> Project -> import the repo. Framework is detected as Next.js.
3. Settings -> Environment Variables, add the values from `.env.example` (at least `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`).
4. Deploy. Without the Supabase variables the site shows sample data so you can see it working.

Run locally: `npm install && cp .env.example .env.local && npm run dev`

## What it expects
- Sales table(s) with columns TR_DT, PARTY_NM, STATE_NM, PRODUCT, PBRAND_NM, PSUBGROUP_NM, MRP_RATE, NETRATE, QTY, TAXABLEAMT. Several tables: `SALES_TABLES=sheet1,sheet2,...`
- **A row with negative QTY is treated as a return.** If your returns are marked differently, change the one line in `lib/cube.ts` (`if (x.qty >= 0)`).
- Optional goods-return table (`GR_TABLE`, default `goods_returns`) with columns date, party, pcs, reason, group, transport, dn.
- Financial year runs April to March. Data is cached for 5 minutes; "Refresh data" forces a re-read.
- Set `DASHBOARD_PASSWORD` to protect the site with a password.
