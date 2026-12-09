# Deployment

The app runs as two Vercel projects in the `01fe24bci062-6092s-projects` team:

| Project | What it serves | How it deploys |
|---|---|---|
| `mini-project-team-3` | the Next.js website, https://mini-project-team-3.vercel.app | automatically on every push to `main` |
| `smart-campus-engine` | the Python engine, https://smart-campus-engine.vercel.app | **by hand with the Vercel CLI** (see below) |

The website reaches the engine through `ALGORITHM_ENGINE_URL`
(`https://smart-campus-engine.vercel.app`) and proves itself with
`CAMPUS_GATEWAY_SECRET`, which must be the same in both projects. The engine
stores its workflow state in Supabase through `CAMPUS_DATABASE_URL`.

## Deploying the Python engine

Do **not** deploy the engine from GitHub: the root `vercel.json` selects
Next.js, so a Git build of this repo in the engine project produces the
website, not the engine. The engine project's *Ignored Build Step*
(Settings → Build and Deployment) is set to a command that always succeeds
(e.g. `exit 0`) so pushes skip it. Keep it that way.

Instead, build the engine bundle and upload it with the CLI:

```bash
python scripts/build_engine_bundle.py      # writes build/engine/
cd build/engine
vercel link --project smart-campus-engine --scope 01fe24bci062-6092s-projects --yes   # first time only
vercel deploy --scope 01fe24bci062-6092s-projects          # preview: check it builds
vercel deploy --prod --scope 01fe24bci062-6092s-projects   # production
```

The bundle is `deploy/engine/` (FastAPI entry `app.py`, `vercel.json`,
Python version) plus `requirements.txt`, `api/` and `src/algorithm_engine/`.

If `smart-campus-engine.vercel.app` was ever pointed at a build by hand
(`vercel alias set`), new production builds do not take it over. Point it
at the new build, and use the same command to go back if something breaks:

```bash
vercel alias set <new-build>.vercel.app smart-campus-engine.vercel.app --scope 01fe24bci062-6092s-projects
```

After any engine deploy, sign in on the website as HOD, faculty and student
and check the dashboards load data.

## Secrets

Keep `.env.local`, credentials, tokens, and database files out of source
control. Store hosted credentials in Vercel's server-side environment
settings; never use a `NEXT_PUBLIC_` prefix for secrets.

## Speed checklist (hosting settings)

Every save or refresh goes Browser → Vercel → Python engine → Supabase and
back, so these settings matter more than the code:

1. **Keep the engine awake.** Free Render/Railway/Koyeb plans sleep after
   about 15 idle minutes, and waking up takes 30-60 seconds. Use an
   always-on plan, or set the GitHub repository secret `ENGINE_HEALTH_URL`
   (e.g. `https://your-engine.onrender.com/health`) so
   `.github/workflows/keep-engine-awake.yml` pings it every 10 minutes.
   UptimeRobot or cron-job.org can do the same job.
2. **Use one region for all three.** Find the Supabase region under Project
   Settings → General, then pick the nearest Vercel function region
   (Settings → Functions → Function Region, e.g. `bom1` for Mumbai,
   `sin1` for Singapore) and host the engine in the same area.
3. **Use the Supabase pooler.** Set the engine's `CAMPUS_DATABASE_URL` to
   the pooler connection string (`...pooler.supabase.com:6543`) from
   Supabase → Connect. The engine keeps a small pool of up to 5 connections
   per process and checks each one before use.
4. **Redeploy the engine** after pulling this change so it installs
   `psycopg[binary,pool]` from `requirements.txt`.
