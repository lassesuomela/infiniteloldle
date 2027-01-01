# Champion data import

`backend/cron/scripts/` adds the champions, skins, abilities and items that Riot has released since the last run, with their pictures. It only adds: existing rows are never changed, except `skinCount`. Reworked champions are updated by a separate script, [by hand](#reworked-champions). Old items are not imported.

## Commands

Run in `backend/` with `DATABASE_URL` set and the Prisma client generated (`npm run db:gen`):

| Command | Does |
| ------- | ---- |
| `npx tsx cron/scripts/saveNewChampions.ts` | Adds missing champions with their skins and abilities, then records the patch in `lol_patches` |
| `npx tsx cron/scripts/saveNewSkins.ts` | Adds missing skins of saved champions, then sets every `skinCount` |
| `npx tsx cron/scripts/saveNewAbilities.ts` | Adds missing abilities of saved champions |
| `npx tsx cron/scripts/saveNewItems.ts` | Adds missing items and logs the saved ones that are no longer sold |
| `npx tsx cron/scripts/checkData.ts` | Read-only. Lists missing rows, empty fields, missing pictures, text Riot has changed since and items no longer sold |
| `npx tsx cron/scripts/updateReworks.ts` | Read-only. Lists reworked champions and what changed |
| `npx tsx cron/scripts/updateReworks.ts --apply` | Gives them their new names and pictures |

All exit with 1 when something failed or is missing. What failed is tried again on the next run.

## Flow

```mermaid
flowchart TD
  cron[cron.sh] --> prep[npm ci, prisma generate]
  prep --> C[saveNewChampions]
  C --> list[DDragon championFull.json<br/>minus champions in the DB]
  list -- nothing new --> patch
  list -- each new champion --> build[Build the row]
  dd[(DDragon<br/>name, title, resource, range,<br/>skins, abilities)] --> build
  uni[(Riot Universe<br/>region, release year, gender)] --> build
  cd[(Game client files<br/>position, genre, damage type)] --> build
  build -- a field is missing --> fail[Log, save nothing, exit 1]
  build --> pics[Download icon, ability icons, splashes<br/>write webp to backend and frontend]
  pics -- icon, ability or every splash failed --> fail
  pics --> row[(One insert: champion, skins, abilities)]
  row --> patch[(Record the patch if every champion was saved)]
  patch --> S[saveNewSkins]
  fail --> S
  S --> sdiff[DDragon skins without chromas<br/>minus champion + number in the DB]
  sdiff --> splash[Splash from DDragon,<br/>else from the game client files]
  splash --> srow[(Insert skins that have a picture,<br/>set skinCount)]
  srow --> A[saveNewAbilities: same, by champion + key]
  A --> I[saveNewItems]
  I --> idiff[DDragon items sold on Summoner's Rift<br/>minus id or name in the DB]
  idiff --> irow[(Insert items that have a picture)]
  idiff -- saved but no longer sold --> report[Only log them]
  irow --> restart[restart.sh rebuilds the images]
```

## Sources

| Field | Source |
| ----- | ------ |
| Champions, `name`, `title`, `resource`, `rangeType`, skins, abilities, pictures | DDragon. `None` and an empty resource are saved as `Manaless`, a range of 350 or more is `Ranged` |
| `region`, `released` | Universe `search/index.json`. No faction is saved as `Runeterra` |
| `gender` | Pronouns in the Universe biography (`utils/gender.ts`): 1 male, 2 female, 3 other |
| `position` | Client files, `champion-rune-recommendations.json`: the Summoner's Rift positions Riot has runes for, so it includes off-roles |
| `genre` | Client files, `champion-summary.json` |
| `damageType` | Client files, `champions/<key>.json` |
| Items | DDragon `item.json`: purchasable, in the store and on Summoner's Rift. Pictures go to `backend/items` (for the round picture, solo and versus) and `frontend/public/items` |

The client files are Riot's, but Riot doesn't serve them. They come from the mirror at `raw.communitydragon.org`. If it is down, no new champion is saved. Don't bring back `cdn.merakianalytics.com`: it stopped at patch 15.15.1.

Things that look odd but are needed:

- DDragon lists chromas as skins with a `parentSkin`. They have no splash art.
- Riot renames skins, so they are matched by number, not name.
- Champions are joined on the numeric key, because the client files spell some ids differently (`FiddleSticks`). In Universe, Renata's slug is `renataglasc`.
- DDragon answers 403, not 404, for a missing picture.
- Item ids above 9999 are copies for other modes, although DDragon says some are sold on Summoner's Rift.
- Item names are unique in the database. Of several ids with one name the lowest is saved, and an item that got a new id keeps its old one.
- Some saved values were set by hand and no source has them, such as `Melee,Ranged` for Jayce or `Bilgewater` for Fizz. That is why existing rows are left alone.

## Reworked champions

`updateReworks.ts` compares names and pictures with DDragon, because Riot's data doesn't say who was reworked and the names can stay the same (Xin Zhao). A champion counts as reworked with a new base splash, or with at least 3 abilities that have a new name or icon. Single new icons are common and are left out.

- Pictures are compared at 32x32 with the ones in both image folders, so run it where the real pictures are. A picture that isn't on disk doesn't count as changed.
- `--apply` renames the rows in place, so players keep their solved rounds, and replaces the icon, the ability icons and the splash of every saved skin. If a picture can't be downloaded, that champion is left as it was and the script exits with 1.
- `checkByHand` lists a `resource` or `rangeType` that differs from DDragon. The script never changes them, because some were set by hand. Position, genre and damage type aren't compared.
- Afterwards run `restart.sh`, since the pictures are copied into the images at build time. Versus keeps rendered pictures by name in the `loldle-pictures` volume and can show the old ones for up to a week, unless the volume is deleted while the API is stopped.

## Cron

`backend/cron.sh` runs the four imports with `DATABASE_URL_CRON` from `backend/.env` and then `restart.sh`, because the pictures are copied into the images at build time. It restarts after a failed import too, since saved rows need their pictures, and then exits with 1.

Cron starts with a short `PATH`. If Node isn't in `/usr/bin`, set it in the crontab, along with a log file:

```
PATH=/path/to/node/bin:/usr/local/bin:/usr/bin:/bin
0 4 * * * /path/to/infiniteloldle/backend/cron.sh >> /var/log/loldle-import.log 2>&1
```

### Sentry

With `SENTRY_DSN` in `backend/.env`, failures are reported in two ways:

- **Issues**: an import that throws or leaves something unsaved sends one issue tagged `job` (`utils/runJob.ts`). `checkData.ts` reports nothing, since it is run by hand.
- **Cron monitor `data-import`**: `cron.sh` checks in at the start and the end. This catches what no import can report: `npm ci` or `restart.sh` failing, a run that hangs, and a run that never starts.

Create the monitor once in Sentry (type Cron) with the slug `data-import`, the schedule and time zone of the crontab, and a maximum runtime long enough for the image build, such as 60 minutes. Check-ins don't create it.

## Not imported

- **Species**: Universe has `races` for only 13 of 173 champions. The LoL wiki (`wiki.leagueoflegends.com`) has `|species=` in the infobox of every `Universe:<Champion>` page, as wikitext: former species are struck out (`<s>`), some are "Unknown". It needs a new column and a check by hand.
- **Removed items**: items no longer sold stay in `items` and can still be the answer. Moving one to `old_items` is a manual step, because deleting it from `items` also deletes the players' `UserSolvedItems` rows for it.
- **Changed text**: `checkData.ts` lists renamed skins, abilities and items. Only reworked champions are updated, with [`updateReworks.ts`](#reworked-champions).
