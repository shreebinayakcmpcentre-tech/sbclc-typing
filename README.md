# Shree Binayak Typing Master Pro — Guest / Student / Admin Edition

This adds a real backend to your existing typing test so it can support three modes:

- **Guest** — no account needed. Can practise every level except competitions. Nothing is saved.
- **Student** — registers/logs in. Progress is saved on the server. A level only unlocks once the
  previous level is completed at **15+ WPM**. Students can also access Competition events.
- **Admin** — logs in with a passcode. Can enable/disable individual levels, turn competition
  events on/off, and post a scrolling notice that Guests and Students both see.

## What's in this folder

```
sbclc-typing/
├── server/            Node.js + Express + SQLite backend (the API)
│   ├── server.js
│   ├── package.json
│   └── .env.example
└── public/
    └── index.html      Your typing app, now wired up to the backend
```

The backend also serves `public/index.html` directly, so in the simplest setup you only
deploy **one** app and it's both the API and the website.

---

## 1. Run it on your own computer first

You'll need [Node.js](https://nodejs.org) version 18 or newer installed.

```bash
cd server
npm install
cp .env.example .env
```

Open `.env` and change `ADMIN_PASSCODE` to something private, and set `JWT_SECRET` to a long
random string (you can generate one at https://www.random.org/strings/ or just mash the keyboard).

```bash
npm start
```

You should see `SBCLC Typing backend listening on port 4000`. Now open your browser to:

```
http://localhost:4000
```

That's your typing app — Guest mode works immediately, Student registration/login works,
and Admin login works with the passcode you set in `.env`.

---

## 2. Hosting it for real (free options)

Because this needs a real server (not just static hosting), the two easiest **free** places
to run it are **Render** and **Railway**. Steps below use Render since it has the simplest
free tier for small Node apps with a persistent disk (needed for the SQLite database file).

### Step-by-step on Render

1. **Put the project on GitHub.**
   - Create a new GitHub repository (e.g. `sbclc-typing`).
   - Upload this whole `sbclc-typing` folder to it (drag-and-drop works on github.com, or use
     `git init && git add . && git commit -m "init" && git push`).

2. **Create a Render account** at https://render.com (free, sign in with GitHub is easiest).

3. **New Web Service:**
   - Click **New +** → **Web Service**.
   - Connect your GitHub repo.
   - **Root Directory:** `server` (important — this tells Render where `package.json` is).
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free.

4. **Add a persistent disk** (so your database, notices, and student accounts aren't wiped
   every time the app restarts):
   - In the service settings, go to **Disks** → **Add Disk**.
   - Mount path: `/opt/render/project/src/server` (or wherever your repo's `server` folder
     lands — Render shows you the exact path). Size: 1 GB is plenty.
   - This keeps `data.json` safe across deploys and restarts.

5. **Set environment variables** (Render dashboard → **Environment**):
   - `JWT_SECRET` = a long random string
   - `ADMIN_PASSCODE` = your chosen admin passcode
   - `CORS_ORIGIN` = `*` (fine since the frontend is served by this same app)
   - `PORT` — leave unset; Render sets this automatically and the server already reads it.

6. Click **Create Web Service**. Render will build and start it — after a minute or two you'll
   get a public URL like `https://sbclc-typing.onrender.com`. That's your live site.

**Note on the free tier:** Render's free web services "sleep" after 15 minutes of no traffic
and take ~30-60 seconds to wake back up on the next visit. That's fine for a small learning
centre's usage; if you outgrow it, Render's cheapest paid tier removes the sleep.

### Alternative: Railway

Railway (https://railway.app) works almost identically:
1. New Project → Deploy from GitHub repo.
2. Set the root/service directory to `server`.
3. Add the same three environment variables as above.
4. Railway gives your service a persistent volume automatically for the SQLite file, or you
   can attach one under **Settings → Volumes** mounted at `/app` (adjust if your repo layout
   differs) if you find data isn't persisting.
5. Deploy — Railway gives you a public URL.

### If you'd rather host the frontend and backend separately
You can put `public/index.html` on any static host (Netlify, Vercel, GitHub Pages) and the
`server/` folder on Render/Railway/etc. If you do this, add one line near the top of
`index.html`'s `<head>` (before the closing `</head>` tag) so the frontend knows where the
API lives:

```html
<script>window.SBCLC_API_BASE = "https://your-backend-url.onrender.com/api";</script>
```

And set `CORS_ORIGIN` on the backend to your frontend's exact URL (not `*`) so browsers allow
the requests.

---

## 3. Using the app

- **Guests:** click "Continue as Guest" — everything works except the Competition section,
  which is hidden.
- **Students:** register once with name/email/password, then log in any time. Progress and
  unlocked levels are remembered on the server. Finishing a level's passages at 15+ WPM
  unlocks the next level in that category automatically.
- **Admins:** click the 🔐 button (top-right) any time, enter the passcode from your `.env`
  file, and you can:
  - Turn the Independence Day / Republic Day competitions on or off for students.
  - Post a scrolling notice (shown to Guests and Students at the top of the page).
  - Enable/disable individual levels (1–15) per category — this hides a level from
    everyone, separate from a student's own progress.
  - Upload/edit passages per level (this feature was already in your original app).

The 🔁 button (top-right) lets anyone switch mode / log out back to the Guest/Student/Admin
choice screen.

---

## 4. Things worth knowing / limitations of this first version

- Passwords are securely hashed (bcrypt) and sessions use signed JWTs — reasonable security
  for a small centre, but this hasn't been audited for production use at scale.
- The custom-passage editor in the Admin Panel still saves to the browser's `localStorage`
  as it did originally — only the new features (auth, progress, events, notices, level
  enable/disable) talk to the backend. If you'd like passages moved to the backend too
  (so they're shared across devices), that's a natural next step.
- Data (student accounts, progress, notices, level settings) is stored in a single file:
  `server/data.json`. It's created automatically the first time the server starts. Back it
  up occasionally if you care about not losing it — just copy that file somewhere safe.
- This backend deliberately avoids any package that needs compiling (like `better-sqlite3`
  or `sqlite3`), because that requires Python and C++ build tools that most people don't
  have installed. Every dependency here (`express`, `cors`, `bcryptjs`, `jsonwebtoken`,
  `dotenv`) is plain JavaScript, so `npm install` should always work with nothing extra
  to set up. If you ever add a new npm package yourself, favor "pure JS" ones for the same
  reason — anything whose install log mentions `node-gyp`, `python`, or `Visual Studio`
  is trying to compile native code.
