# Database & migrations

MySQL, with `backend/prisma/schema.prisma` as the source of truth. The Prisma client is generated to `backend/generated/prisma` (excluded from tsc; the build copies it into `dist/`).

## Changing the schema

1. Edit `prisma/schema.prisma`.
2. Run `npm run db:migrate` to create a migration in `prisma/migrations/`, then commit it.
3. Run `npm run db:gen` to regenerate the client.
4. Update `backend/mysql-docker/db.sql`. CI's test database is built from this file, so integration tests fail if it's out of date. This is a known workaround, not best practice: the dump can drift from the migrations. The planned replacement is for CI and new environments to run `prisma migrate deploy` on an empty database plus a separate seed script. If you're asked to work on CI or test setup, move it in that direction rather than adding more reliance on `db.sql`.

## Legacy → use instead

| Legacy | Use instead |
| ------ | ----------- |
| Hand-written SQL in `backend/migrations/*.sql` | Prisma migrations (`npm run db:migrate`) |
| Hand-maintained `mysql-docker/db.sql` as the CI/test DB source | `prisma migrate deploy` + a seed script (planned; keep `db.sql` in sync until then) |
| `populateDBScripts/` (Python, deprecated: don't use, fix or extend) | `backend/cron/scripts` |

## Data population

- `backend/cron/scripts/` is **the** way to import data. `saveNewChampions` / `saveNewSkins` / `saveNewAbilities` fetch from DDragon, write to the DB through Prisma, and download and convert images to webp under `backend/images/`. All the logic is in `cron/scripts/utils/ddragon.js`. Run them from `backend/`, because the image paths are relative. On the server, `cron.sh` runs them with `DATABASE_URL_CRON`. They don't handle items or old items. Put any new import or scraping logic here.
- Versus item rounds read item sprites on the server from `backend/items/<itemId>.webp`, a copy of `frontend/public/items/`. Copy the folder there whenever items are updated, before the backend image is built; `npm run build` copies it into `dist/`.
