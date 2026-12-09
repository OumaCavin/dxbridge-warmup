# Tasklist - ATF AI Challenge warm-up

[![Live app](https://img.shields.io/badge/live%20app-46E3BD?logo=render)](https://dxbridge-warmup.onrender.com/)
![Node.js](https://img.shields.io/badge/Node.js-22-5FA04E?logo=node.js)
![JavaScript](https://img.shields.io/badge/JavaScript-ES%20modules-F7DF1E?logo=javascript)
![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite)
![HTML5](https://img.shields.io/badge/HTML5-E34F26?logo=html5)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?logo=css)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker)
![Render](https://img.shields.io/badge/Render-46E3BD?logo=render)
![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions)
![dependencies](https://img.shields.io/badge/dependencies-zero-brightgreen)
![tests](https://img.shields.io/badge/tests-40%20passing-22c55e)
![licence](https://img.shields.io/badge/licence-MIT-green)

A to-do list web application with user accounts, built by the DxBridge AI team for the warm-up stage of the ATF AI Challenge. Lists and items live on the server, so a signed-in user sees the same data from any browser, and one account can never reach another's data.

- **Live app:** https://dxbridge-warmup.onrender.com/
- **Repository:** https://github.com/OumaCavin/dxbridge-warmup
- **Team:** DxBridge AI - Cavin Otieno Ouma, Brian Kipyego, Sharon Mwangi, Joyrose Achieng, Ferdinand Aywa
- **Licence:** MIT

## Test account

| Field | Value |
| --- | --- |
| Email | `judge@dxbridge.ai` |
| Password | `Tasklist!2026` |

The account is created when the server starts with an empty database, and it holds two lists, "Site preparation" and "Follow-ups", with five items between them, one of them already done and the rest open, so there is something to look at straight away. Sign in with it on the sign-in page, or create an account of your own.

## What was built

| Requirement | How it is met |
| --- | --- |
| Sign up with an email and password | The create-account tab takes an email, an optional username and a password, and signs the new account straight in |
| Sign in and sign out | The sign-in tab takes an email or a username and a password; sign out is in the header |
| The session persists across refreshes | The session is a server-side record referenced by an HttpOnly cookie, so it survives a reload and a closed tab until it expires or the user signs out |
| Signed-out visitors reach no list data | Every data request without a session is refused with 401, and the application page sends a visitor who is not signed in to the login page |
| Clear errors | Empty fields, a password under eight characters, a malformed email, a duplicate email, a taken username and a wrong password each produce their own message. A wrong password and an unknown account produce the same message, so accounts cannot be guessed |
| Create, rename and delete lists | Lists are created in the sidebar, renamed with the rename button and deleted with the delete button, which asks for confirmation first |
| A user sees only their own lists | Every query is filtered by the signed-in user, and a request for someone else's list or item is answered with 404 rather than the data |
| Add, edit, complete and delete items | Items are added with an optional due date, edited in place, ticked off and unticked, and deleted |
| Done items look different | Completed items are struck through, dimmed and moved below the open ones |
| Each list shows the open count | The sidebar shows "n open" per list and the list header repeats the count |
| Stored on the server | Lists and items are rows in a SQLite database on the server, not in the browser, so signing in from another device shows the same lists |
| One user cannot reach another user's data | Ownership is checked on every read and every write, including requests that change the identifier in the URL |
| Live on a public HTTPS URL | Deployed as a Node service behind HTTPS |
| Responsive | The layout is one column on a phone and two columns on a desktop, with touch targets of at least 44 pixels |
| Usable without instructions | The screen states what to do: "New list", "New item", "Add task" |
| Reproducible | `npm install` has nothing to install, and `npm start` runs it on any machine with Node 22 |

Beyond the required list, the application also carries due dates with overdue items highlighted, filters for all, open and done, a clear-done button, a dark mode, and the `n` and `l` keyboard shortcuts for the item and list fields.

## Stack and hosting

| Part | Choice |
| --- | --- |
| Language | JavaScript, ECMAScript modules, Node 22 |
| Runtime | `node:http` and `node:sqlite`, both built into Node |
| Dependencies | None. There is no `node_modules`, no bundler and no build step |
| Database | SQLite, one file, through `node:sqlite` |
| Front end | Plain HTML, CSS and JavaScript modules served by the same process |
| Hosting | A container service on Render, free plan, https://dxbridge-warmup.onrender.com |
| Secrets | None. The application needs no API keys, no signing secret and no external service |

There is deliberately nothing to install before running it. The whole application is the files in this repository, and the tests run on the Node built-in test runner.

## Running it locally

~~~
npm test          # runs the test suite with the Node built-in test runner
npm start         # serves the application on http://localhost:3000
~~~

There is no `npm install` step because there are no dependencies. The application needs Node 22.5 or later, because it uses the built-in SQLite module. Over plain HTTP on localhost, set `SECURE_COOKIES=false` so the session cookie is not marked secure:

~~~
SECURE_COOKIES=false npm start
~~~

Then open http://localhost:3000. The judge account is created on the first run.

Every setting has a default, and they are listed in [.env.example](.env.example).

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | The port the server listens on |
| `DATABASE_FILE` | `./data/app.db` | Where the SQLite file lives. Point it at a persistent volume in production |
| `SESSION_DAYS` | `7` | How long a session lasts |
| `SECURE_COOKIES` | `true` | Set to `false` only for local HTTP |
| `DEMO_SEED` | `true` | Creates the judge account when the database is empty |
| `DEMO_EMAIL` | `judge@dxbridge.ai` | The judge account's email |
| `DEMO_PASSWORD` | `Tasklist!2026` | The judge account's password |

## Deploying it

The application is a Node service that listens on `PORT` and needs one writable directory for the database file. It is ready for any platform that runs a container or a Node process.

### With Docker

~~~
docker build -t dxbridge-warmup .
docker run -p 3000:3000 -v tasklist-data:/app/data dxbridge-warmup
~~~

### On Render, Fly.io or Railway

The repository carries a configuration file for each, so the platform can build and start it without further instructions:

| Platform | File | What to do |
| --- | --- | --- |
| Render | [render.yaml](render.yaml) | New, Web Service, pick this repository. The build and start commands are already in the file. This is how the live deployment is built |
| Fly.io | [fly.toml](fly.toml) | `fly launch --no-deploy`, then create the volume with `fly volumes create warmup_data` and `fly deploy` |
| Railway | [railway.toml](railway.toml) | New project from this repository, then add a volume and point `DATABASE_FILE` at it |

Set `DATABASE_FILE` to a path on a persistent volume. Without one the database is written to the container's own disk, which is erased when the container is replaced.

## Tests

~~~
npm test
~~~

The suite covers the account rules: signing up, signing in, signing out, the session surviving a refresh, duplicate accounts, empty fields, short passwords, wrong passwords, unknown accounts producing the same message, the throttle on repeated failures, and the fact that a password never reaches the database as text. It covers the data rules: creating, renaming and deleting lists, adding, editing, completing and deleting items, the open count, and that one user can neither read nor change another user's lists and items by editing a URL. It covers the seeded judge account, and that a signed-out visitor is sent to the login page and refused every data request.

The interface was also driven in a headless Chromium browser against the running server: signing up, creating a list, adding and completing items, the filters, renaming a list, signing out, signing in again with the judge account, and confirming that the second account sees only its own lists. No page errors and no console errors were raised.

## Known issues

- **The deployment runs on Render's free plan.** The service is public and stays on the same address, but it sleeps when nobody has used it for fifteen minutes and takes half a minute to wake on the next request. The judge account is created on every start, so it is always there to sign in with.
- **The database file is the only store.** Render's free plan gives the container an ephemeral disk, so anything a user creates is lost if the container is replaced. Point `DATABASE_FILE` at a persistent volume to avoid it.
- **There is no password reset.** The brief lists it as a stretch goal, and it needs an email service that this deployment does not have. A forgotten password means signing in with a different account.
- **There is no sharing between accounts.** Lists belong to one user by design, which is what the brief asks for, and sharing is a stretch goal that was not attempted.
- **The sign-in throttle is per address and per account.** Ten wrong passwords in fifteen minutes lock that account for the rest of the window. People sharing one address are not affected by each other's correct sign-ins, because a successful sign-in clears the counter.
- **The judge account is seeded with a known password.** It is a demonstration account for reviewers, and it should be changed or removed before this application is used for anything real.
- **Items cannot be reordered.** Drag and drop is a stretch goal that was not attempted.

## Project layout

~~~
server/index.js      the HTTP server, the static files and the page routes
server/api.js        the JSON API, the session cookie and the error messages
server/db.js         the SQLite schema and every query, scoped by user
server/auth.js       password hashing and verification with scrypt
server/http.js       cookie parsing, request bodies, headers and error helpers
server/start.js      the entry point: configuration, seeding and start-up
public/index.html    the page structure
public/app.js        the interface, rendering and events
public/styles.css    the styles, light and dark
tests/api.test.js    the test suite
scripts/seed.js      creates the judge account on demand
~~~
