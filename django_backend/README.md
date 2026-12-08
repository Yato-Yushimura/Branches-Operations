# BranchLedger Django API

This folder contains the Django API used by the GitHub Pages frontend. It stores server-side accounts and ledger data in MySQL. GitHub Pages itself is static and cannot connect to a MySQL service running only on your computer.

## Local setup on Windows

1. Make a MySQL database and user. For example, in a MySQL client:

   ```sql
   CREATE DATABASE branchledger CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'branchledger'@'localhost' IDENTIFIED BY 'choose-a-long-password';
   GRANT ALL PRIVILEGES ON branchledger.* TO 'branchledger'@'localhost';
   FLUSH PRIVILEGES;
   ```

2. In PowerShell, install the Python dependencies and set connection details:

   ```powershell
   cd django_backend
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   $env:DJANGO_SECRET_KEY = py -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"
   $env:MYSQL_DATABASE = 'branchledger'
   $env:MYSQL_USER = 'branchledger'
   $env:MYSQL_PASSWORD = 'choose-a-long-password'
   $env:MYSQL_HOST = '127.0.0.1'
   $env:MYSQL_PORT = '3306'
   $env:ADMIN_EMAIL = 'you@example.com'
   $env:DJANGO_ALLOWED_HOSTS = 'localhost,127.0.0.1'
   $env:CORS_ALLOWED_ORIGINS = 'https://yato-yushimura.github.io'
   python manage.py migrate
   python manage.py runserver 0.0.0.0:8000
   ```

The local health endpoint is `http://127.0.0.1:8000/api/health`. `runserver` is for local development only; do not expose Django's development server directly to the internet.

## Make the API reachable by the website

The live site is `https://yato-yushimura.github.io/Branches-Operations/`. The browser needs a **public HTTPS base URL** for Django, and that server must allow `https://yato-yushimura.github.io` in `CORS_ALLOWED_ORIGINS`. When the API responds at `/api/auth/status`, open the site, expand **Connect a Django/MySQL backend**, and paste only the base URL, such as `https://api.example.com` (no `/api` suffix). The page remembers the URL in that browser.

### Railway setup

Railway can host the Django API and MySQL in one project. Set the Django service root directory to `/django_backend`; Railway detects `requirements.txt` and uses the included `Procfile`. Add a Railway MySQL service and use private networking between the two services. Map the database service variables `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, and `MYSQLDATABASE` to the Django service variables with Railway's reference syntax. Set `DJANGO_SECRET_KEY` to a generated secret, `DJANGO_ALLOWED_HOSTS` to `.up.railway.app`, `ADMIN_EMAIL` to the email you will use for the first administrator account, and `CORS_ALLOWED_ORIGINS` to `https://yato-yushimura.github.io`. Set the pre-deploy command to `python manage.py migrate`, then generate a public HTTPS domain for the Django service (leave MySQL private). Paste that domain into the GitHub Pages backend connection field. The API rejects first-admin setup until `ADMIN_EMAIL` is configured and only accepts that address.

The Railway Free plan currently includes $5 of monthly usage and no credit card, with services that sleep after idle time and wake on requests. The included MySQL volume is 0.5 GB; services stop if the usage credit runs out. The Railway trial shown in the dashboard is a one-time $5 allowance; after the trial, switch to the Free plan to avoid being prompted to upgrade. Free plan backups are not enabled by default. Check current usage and enable a backup plan before relying on it for business-critical records.

Run `python manage.py migrate` as a release/pre-deploy command. The database address must be reachable from the service; a MySQL server bound to `localhost` on your PC cannot be reached by a cloud host.

For a temporary personal connection, you can run Django on your PC and use a secure HTTPS tunnel that forwards to port 8000. Your computer, MySQL, and tunnel must stay running. Do not expose MySQL's port 3306 publicly, and do not use Django's development server as a production service. A stable hosted setup needs a remotely reachable MySQL database and production Django host.

The frontend can also be preconfigured at build time by setting the GitHub repository Actions variable `VITE_API_BASE_URL` to the public API base URL. Without a working server URL it continues to offer browser-only storage; browser-only accounts and records are separate from MySQL and do not sync.

## API notes

The API implements the authentication, workspace, ledger CRUD, user administration, CSV export, Google Sheets proxy, and token endpoints used by the current frontend. The `/mcp` endpoint currently supports only basic initialization and ping; full MCP tool/resource parity with the previous Express backend is not implemented here yet.
