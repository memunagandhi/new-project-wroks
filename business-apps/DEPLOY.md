# How to put these apps on the internet (Render)

Short answer: the code does not host itself. You need a server. Render is a good fit because it connects to your GitHub repo and deploys on every push. You can run **all seven apps as one Render service**.

## 1. What goes where
| Part | Technology | Where it runs |
|---|---|---|
| `business-apps` (seven apps) | Python / Flask | **One** Render **Web Service** (Python) |
| `ir-dashboard` | Python / Flask | Its own Web Service (it is a separate app) |
| `rag-seo-brief` | Python / Streamlit | Streamlit Community Cloud, or its own Render Web Service |
| `parts-catalogue-app` | Next.js (Node) | Its own Web Service (Node) |
| `ecommerce-seo-demo` | Node, no dependencies | Its own Web Service (Node) |
| All the static folders (`dist/` sites, `index.html` pages) | HTML | A Render **Static Site** or GitHub Pages |

**Next.js and Flask cannot share one process** (one is Node, the other Python), so each needs its own service. Several services can come from the same GitHub repo: you choose a **Root Directory** for each.

## 2. Deploy the seven business apps as one service
1. Push the repo to GitHub (already done: `new-project-wroks`).
2. In Render: **New → Web Service**, connect the repo.
3. Fill in:
   - **Root Directory:** `business-apps`
   - **Runtime / Language:** Python 3
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `gunicorn wsgi:application --workers 1 --threads 4`
4. **Environment variables** (Environment tab):
   - `ADMIN_PASSWORD`: a long password, 10 or more characters (this is the first admin's password, user name `admin`)
   - `SECRET_KEY`: a long random string, 24 or more characters
   - `SESSION_COOKIE_SECURE` = `1`
   - `SEED_DEMO` = `1` only if you want fictional demo data. Leave it out for real use.
   - Optional: `ENABLED_APPS` = `gym,school` to serve only some apps
   - If Render picks a Python version that fails, add `PYTHON_VERSION` (for example `3.12.7`).
5. Create the service. When it is live you get one address. The apps are at `/nails`, `/gym`, `/logistics`, `/school`, `/saas`. Sign in as `admin`, then add staff users at `/<app>/users`.
6. Open `/<app>/healthz` to check it is up (it answers `ok`).

To generate a good secret key on your computer: `python -c "import secrets; print(secrets.token_urlsafe(32))"`.

## 3. Your data: this part matters
- The apps store data in SQLite files inside the `DATA_DIR` folder (default `data/`).
- **On Render's free plan the disk is wiped on every deploy and restart**, so you will lose records. That is fine for a demo, not for real use.
- For real use, choose a plan with a **persistent disk**, mount it (for example at `/var/data`), and set `DATA_DIR=/var/data`.
- Back up by downloading those `.db` files regularly. A future upgrade is moving to Postgres.
- Free web services also **go to sleep when idle** and the first request can take about a minute. Check Render's current plan limits before you promise anything to a customer.

## 4. Updating
Change code, `git push`, and Render redeploys. Run `python -m unittest discover -s tests` before you push.

## 5. Other parts of the repo
**Static pages** (landing page, `dist/` folders): Render **New → Static Site**, Root Directory empty, Publish Directory `.`. Or use GitHub Pages (Settings → Pages → Deploy from a branch → `main` / root).

**Next.js app** (`parts-catalogue-app`): Web Service, Root Directory `parts-catalogue-app`, Build `npm install && npm run build`, Start `npm start`, environment variables from its `.env.example`.

**Node demo** (`ecommerce-seo-demo`): Web Service, Root Directory `ecommerce-seo-demo`, Build empty, Start `node server.js`, `SITE_ORIGIN` set to its public address.

**Passage scorer** (`ir-dashboard`): Web Service, Root Directory `ir-dashboard`, Build `pip install -r requirements.txt`, Start `gunicorn "app:create_app()"`, variables `DASHBOARD_PASSWORD` and `SECRET_KEY`, `SESSION_COOKIE_SECURE=1`.

**Streamlit tool** (`rag-seo-brief`): easiest on Streamlit Community Cloud (connect the repo, main file `rag-seo-brief/app.py`). On Render use Start `streamlit run app.py --server.port $PORT --server.address 0.0.0.0` with Root Directory `rag-seo-brief`.

## 6. Before real customers use it
- Use HTTPS only (Render provides it) and keep `SESSION_COOKIE_SECURE=1`.
- Give each person their own account; keep admins to a few people.
- Use strong passwords and never put them in the repo.
- Decide who owns backups and what happens when someone leaves.
- For a school: get your data protection responsibilities in order first.
