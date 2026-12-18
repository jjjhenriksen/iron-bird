# Preview first-run storage

On Node 24 run `node --test administration/setup.test.mjs` with temporary
synthetic folders. To inspect an existing absolute local folder from the repo:

    node --input-type=module -e "import { previewSetup } from './administration/setup.mjs'; const plan = previewSetup(process.cwd()); console.log(plan.state); plan.cancel?.(); console.log(plan.state)"

Check the resolved SQLite destination before proceeding. A blocked state
gives the next step; choose another folder rather than removing a database
or recovery file. Cancel discards the plan in memory. Preview never opens
SQLite, creates folders, installs software or edits settings.

The path is local and private. The host supplies a trusted directory; this
is a momentary access check, not a reservation, sandbox or disk-space test.
A later installer must independently revalidate and prevent overwrite.
Only the separate Core compatibility test explicitly opens a new database.
