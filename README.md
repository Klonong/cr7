This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Admin security setup

Set `DATABASE_URL` and a unique, random `JWT_SECRET` of at least 32 characters in the hosting environment. Apply the committed migrations with `npx prisma migrate deploy` before serving admin requests. Login and upload limits use PostgreSQL so every app instance shares the same counters.

Set `ADMIN_SEED_USERNAME` and a unique `ADMIN_SEED_PASSWORD` of at least 15 characters, then run `npm run db:bootstrap-admin` to create a super-admin without loading demo data. This command leaves an existing account's password unchanged. To recover an installation that used the old demo password, bootstrap a new username and then reset or deactivate the old account in the admin panel. Rotate any JWT secret previously shared or copied from the old template.

Browser admin writes require the request's same-origin `Origin` header. For a self-hosted reverse proxy, preserve the public `Host` and set the forwarded protocol at the ingress. To enable per-IP login limits, `TRUSTED_CLIENT_IP_HEADER` can name a header your ingress always overwrites with one client IP. Vercel uses its platform-provided `X-Forwarded-For`.

Keep Cloudflare R2 credentials in the hosting environment or an ignored local `.env`. Revoke any keys that were committed to Git, and install replacement bucket-scoped credentials in the host.

## Production deployment

Pushes to `main` run lint in GitHub Actions. The [deployment workflow](.github/workflows/deploy-production.yml) then publishes the approved commit through GitHub’s Deployments API. The Tencent VPS polls for these requests over HTTPS, builds the commit with the existing production environment, and switches releases after the build passes. It restores the previous release if the new one fails its startup checks. GitHub Actions checks the exact deployed commit, homepage, and catalog API over public HTTPS before marking the deployment successful.

On the production VPS, install these files as root from the reviewed repository revision. The existing `cr7.service`, `/srv/cr7` release directory, and `/etc/cr7/app.env` provide the application and database settings.

```sh
install -m 0755 scripts/deploy/vps.sh /usr/local/sbin/cr7-deploy
install -m 0644 scripts/deploy/cr7-deploy.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now cr7-deploy.timer
```

Check VPS logs with `journalctl -u cr7-deploy.service`. The workflow can also be run manually from `main` to retry a failed deployment. If Prisma reports pending migrations, the VPS keeps serving the previous release until the migrations are applied and the workflow is rerun.
