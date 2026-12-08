# BranchLedger

Multi-branch operations ledger for tracking expenses, worker payroll, inventory stock, equipment readiness, and historical audit logs across warehouses, retail stores, and remote project sites.

## Core Capabilities

- **Admin-Controlled Workspace**: First-run Admin bootstrap (`ADMIN_EMAIL` / inline setup) with strict role-based access control. Only the administrator can create user accounts, branches, operational categories, inventory SKUs, equipment assets, and MCP tokens.
- **Expenses, Payroll & Equipment**: Record dated expenses and worker disbursements with **Cash**, **GCash**, or **Bank Transfer** channels, update stock levels, and track equipment operational readiness in real time.
- **Automated Reporting Engine**: Aggregates multi-branch totals via Python (`backend/report_engine.py`) with TypeScript fallback.
- **Styled Spreadsheet Exports & Google Sheets Sync**:
  - Client-side OOXML `.xlsx` generator (`src/utils/spreadsheet.ts`) with minimal monochrome formatting (`#18181B` headers, `#F4F4F5` summary sections, `#,##0.00` currency cells, frozen headers, and auto-sized columns).
  - RFC-4180 `.csv` download.
  - Server-proxied Google Sheets creation & sync (`/api/sheets/*`).
- **Model Context Protocol (MCP) Server**: Authenticated JSON-RPC 2.0 endpoint at `POST /mcp` for external AI clients and tools.
- **Django + MySQL API**: `django_backend/` provides the Django API and MySQL persistence for server-side admin login and ledger data. The GitHub Pages build can be connected to its public API URL from the sign-in page or by setting the `VITE_API_BASE_URL` Actions variable.

## Environment Configuration

Copy `.env.example` to `.env` (never commit `.env` or `firebase-applet-config.json`):

```env
GEMINI_API_KEY="your_key"
APP_URL="http://localhost:3000"
SQL_HOST="127.0.0.1"
SQL_USER="postgres"
SQL_PASSWORD="your_db_password"
SQL_DB_NAME="branchledger"
ADMIN_EMAIL="admin@company.com"
SESSION_SECRET="replace_with_random_hex_secret"
```

Client Firebase configuration is fetched dynamically from `/api/auth/config` so private configuration files never need to be committed or imported into client bundles.

## Local Development & Verification

```bash
npm install
npm run dev          # Starts Express + Vite on http://localhost:3000
npm run lint         # TypeScript type-check (tsc --noEmit)
npm run build        # Production Vite build (uses relative ./assets/ paths)
```

### Automated Unit Tests

```bash
npx tsx --test src/utils/ledger.test.ts src/utils/spreadsheet.test.ts src/lib/mcp.test.ts
```

## GitHub Pages Deployment

If GitHub Pages is configured to serve directly from the `main` branch root, browsers hit a blank white page because the root `index.html` references the uncompiled `/src/main.tsx` TypeScript entry point.

This repository includes `.github/workflows/deploy.yml` to compile the Vite bundle (`dist/` with relative `base: './'` paths and `.nojekyll`) automatically:

1. Push the repository (including `.github/workflows/deploy.yml`) to GitHub.
2. Open your repository **Settings → Pages → Build and deployment**.
3. Set **Source** to **GitHub Actions** (instead of *Deploy from a branch*).
4. Re-run or push to `main` so the **Build and Deploy to GitHub Pages** workflow publishes `dist/`.

> **Note:** GitHub Pages hosts static frontend files only. Django, MySQL persistence, and server-side Admin authentication require a reachable Django API. MySQL running only on your computer is not reachable from GitHub Pages or a cloud host without an explicitly configured network path. See [`django_backend/README.md`](django_backend/README.md) for setup and hosting steps. The optional `VITE_API_BASE_URL` GitHub Actions repository variable preconfigures the API address.

When GitHub Pages cannot reach the configured backend, the frontend offers a browser-only fallback so you can open the ledger and create a local admin login. Local accounts and ledger entries stay in that browser and do not sync. This mode is not secure server-side authentication; do not use it for sensitive or business-critical data. Google Sheets proxying and MCP access still need the hosted backend.

## MCP Connection Setup

The Django API currently exposes only MCP initialization and ping. Full MCP tools and resources from the original backend are not implemented in this API yet. The UI can manage token records, but the endpoint is not ready for normal MCP client use.

The MCP setup below applies only to the original Express backend deployment:

1. Sign in as the Administrator and open **Admin Console -> MCP Connections**.
2. Issue a scoped Bearer token (`read` or `read_write`). Copy the revealed token immediately — only its SHA-256 hash is stored by that backend.
3. Configure your MCP client to connect via HTTP `POST` to `<APP_URL>/mcp`:

```json
{
  "mcpServers": {
    "branchledger": {
      "url": "https://your-host.example/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_MCP_TOKEN>"
      }
    }
  }
}
```

### Available MCP Tools & Resources

- **Tools**: `list_branches`, `list_categories`, `get_operations_report`, `list_expenses`, `list_inventory`, `list_equipment`, `record_expense` (requires `read_write` scope)
- **Resources**: `branchledger://report/summary`, `branchledger://branches`
