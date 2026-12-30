# Champion data import

`backend/cron/scripts/` adds the champions, skins and abilities that Riot has released since the last run, with their pictures. It only adds: existing rows are never changed, except `skinCount`. Items and old items are not imported.

## Commands

Run in `backend/` with `DATABASE_URL` set and the Prisma client generated (`npm run db:gen`):

| Command | Does |
| ------- | ---- |
| `npx tsx cron/scripts/saveNewChampions.ts` | Adds missing champions with their skins and abilities, then records the patch in `lol_patches` |
| `npx tsx cron/scripts/saveNewSkins.ts` | Adds missing skins of saved champions, then sets every `skinCount` |
| `npx tsx cron/scripts/saveNewAbilities.ts` | Adds missing abilities of saved champions |
| `npx tsx cron/scripts/checkData.ts` | Read-only. Lists missing rows, empty fields, missing pictures and text Riot has changed since |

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
  A --> restart[restart.sh rebuilds the images]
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

The client files are Riot's, but Riot doesn't serve them. They come from the mirror at `raw.communitydragon.org`. If it is down, no new champion is saved. Don't bring back `cdn.merakianalytics.com`: it stopped at patch 15.15.1.

Things that look odd but are needed:

- DDragon lists chromas as skins with a `parentSkin`. They have no splash art.
- Riot renames skins, so they are matched by number, not name.
- Champions are joined on the numeric key, because the client files spell some ids differently (`FiddleSticks`). In Universe, Renata's slug is `renataglasc`.
- DDragon answers 403, not 404, for a missing picture.
- Some saved values were set by hand and no source has them, such as `Melee,Ranged` for Jayce or `Bilgewater` for Fizz. That is why existing rows are left alone.

## Cron

`backend/cron.sh` runs the three imports with `DATABASE_URL_CRON` from `backend/.env` and then `restart.sh`, because the pictures are copied into the images at build time. It restarts after a failed import too, since saved rows need their pictures, and then exits with 1.

Cron starts with a short `PATH`. If Node isn't in `/usr/bin`, set it in the crontab, along with a log file:

```
PATH=/path/to/node/bin:/usr/local/bin:/usr/bin:/bin
0 4 * * * /path/to/infiniteloldle/backend/cron.sh >> /var/log/loldle-import.log 2>&1
```

## Not imported

- **Species**: Universe has `races` for only 13 of 173 champions. The LoL wiki (`wiki.leagueoflegends.com`) has `|species=` in the infobox of every `Universe:<Champion>` page, as wikitext: former species are struck out (`<s>`), some are "Unknown". It needs a new column and a check by hand.
- **Items**: DDragon has `data/en_US/item.json` and `img/item/<id>.png`. In patch 16.24.1, 68 items sold on Summoner's Rift were not in the `items` seed.
- **Changed text**: `checkData.ts` lists renamed skins and abilities. Reworked champions also need new pictures, which the import doesn't fetch, because the rows exist.
