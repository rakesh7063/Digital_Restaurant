# Single-service Render demo

> **Database release gate** — Both Docker entrypoints migrate on startup. Before pushing to an auto-deployed branch, follow the [database security preflight and recovery guide](DATABASE_SECURITY.md). Confirm a tested backup, table ownership and API isolation. Apply the migration only after explicit approval. The separate runtime role is a design for a later cutover.

Use only a new, isolated Supabase project with fictional data. This configuration serves the Vite build, Nest API and Socket.IO on the same Render origin. The local Compose and VPS images remain separate.

1. In Supabase disable the Data API for this Prisma-only project. Open Connect, select Session pooler and keep the port 5432 URL private. Replace the password placeholder with the URL-encoded database password. Append ?sslmode=require&connection_limit=3 if the URL has no query, otherwise use & before the extra options. Keep the supplied user and host. Prisma uses DATABASE_URL for both migrations and the app. The current identity must own the application tables and Prisma history. Follow the role separation plan before introducing a non-owner runtime.
2. Keep the root .env pointing at local PostgreSQL. Never add the hosted URL to Git, frontend settings, chat or screenshots.
3. From Render Dashboard choose New > Blueprint, connect the GitHub repository and select the branch containing render.yaml. Review the single Free web service. Choose the nearest available region to the database. Set DATABASE_URL only in Render. Review the plan before applying. Render generates the JWT secrets. Dockerfile.render reads the public Render URL for both APP_BASE_URL and CORS_ORIGIN unless explicitly set.
4. Applying the Blueprint starts a build and deploys pending Prisma migrations to the selected database. Verify /api/v1/health/ready returns HTTP 200. Open /login and reload /owner/dashboard. A fresh database has no demo accounts. Do not run test fixtures on hosted data.
5. Create the first operator once from a trusted Node 24 workstation after migrations. From the repository root, use the following PowerShell in a private terminal with backend dependencies and Prisma Client installed. The URL and password are entered privately for the child process. This writes a platform operator to the selected database only.

```powershell
$previousPath = $env:NODE_PATH
$previous = $env:DATABASE_URL
try {
  $env:DATABASE_URL = [Net.NetworkCredential]::new('', (Read-Host 'Supabase session URL' -AsSecureString)).Password
  if (([uri]$env:DATABASE_URL).Host -notlike '*.pooler.supabase.com') { throw 'Check the pooler host' }
  $email = Read-Host 'First admin email'
  $password = Read-Host 'New unique admin password, 16+ ASCII characters' -AsSecureString
  $env:NODE_PATH = (Resolve-Path backend/node_modules).Path
  @($email, [Net.NetworkCredential]::new('', $password).Password) | node infrastructure/bootstrap.cjs
  if ($LASTEXITCODE) { throw 'Operator setup failed' }
} finally {
  $env:DATABASE_URL = $previous
  $env:NODE_PATH = $previousPath
  Remove-Variable password -ErrorAction SilentlyContinue
}
```

6. Sign in at /login. Render Free blocks Gmail SMTP. The current build has no HTTP email transport. Leave SMTP settings empty. Invitations, password recovery and demo notification delivery require a supported mail transport before onboarding restaurants. Enquiries can still be stored. Do not use this deployment for live service until email, backups, mobile QR, network recovery and device checks pass.

References: [Supabase Prisma](https://supabase.com/docs/guides/database/prisma), [Render Blueprint](https://render.com/docs/blueprint-spec), [Render Free](https://render.com/docs/free).
