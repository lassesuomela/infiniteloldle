# Pull requests

PRs target `main`. **Merging to `main` deploys to production** (see [deployment.md](deployment.md)).

## Description format

Use exactly these two top-level headings:

```markdown
# Main

Two or three sentences saying what the PR does overall and why. Someone who reads only this should know what it changes.

# Changes

- **Area or file**: what changed and why, at the level a developer reviewing the diff needs. Include the reason when it isn't obvious from the code.
- One bullet per logical change, not per file. Name the key files or functions.
- Mention anything a reviewer or deployer must act on: new env vars, migrations, `db.sql` updates, new secrets, or behaviour changes the frontend depends on.
- Say what you verified (tests, typecheck, manual check) and what you couldn't.
```

Keep it factual and short. Don't list every file touched, and don't repeat the commit messages.
