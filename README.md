# Tasklist - ATF AI Challenge warm-up

A small, dependency-free to-do list web application, built by the DxBridge AI team for the warm-up stage of the ATF AI Challenge.

- **Live app:** https://oumacavin.github.io/dxbridge-warmup/
- **Repository:** https://github.com/OumaCavin/dxbridge-warmup
- **Team:** DxBridge AI - Cavin Otieno Ouma, Brian Kipyego, Sharon Mwangi, Joyrose Achieng, Ferdinand Aywa
- **Licence:** MIT

## What it does

Add a task with an optional priority and due date, edit it, complete it, filter by state, clear what is done, and export or import the list as JSON. Tasks are stored in the browser, so the list survives a reload and a closed tab, and nothing leaves the device.

| Feature | Behaviour |
| --- | --- |
| Add | Title, optional priority (low, normal, high), optional due date |
| Edit | Change the title of any task in place |
| Complete | Tick a task to complete it, untick to reopen it |
| Filter | All, Active and Completed, with live counts |
| Clear | Remove every completed task in one action |
| Export and import | Download the list as JSON, or load a JSON file back into the app |
| Persistence | Stored in localStorage under dxbridge-warmup.tasks.v1 |
| Keyboard | Press n anywhere outside a field to jump to the new-task input |

Overdue tasks are flagged in the task metadata, and the layout works on a phone screen, because the team will build and use the DxIntel worklist under exactly those constraints.

## Design decisions

- **No dependencies and no build step.** The app is plain HTML, CSS and JavaScript modules, so it can be reviewed, run and deployed without a toolchain. Nothing to install, nothing to break.
- **One module for logic, one for the interface.** src/store.js holds the task model, persistence, filters and import and export, with no reference to the DOM. src/app.js renders and wires events. That split is what lets the tests run in Node without a browser.
- **Text is written with textContent, never innerHTML.** A task title is user input, so it can never become markup.
- **Storage failures do not break the app.** If localStorage is unavailable or full, the app keeps working in memory and reports nothing false.
- **Corrupt storage is treated as empty**, not as an error the user has to clear.
- **Accessibility is built in.** Labelled controls, a live status region, visible focus rings, 44 pixel touch targets, and colour that is never the only signal.

## Deployment

The site is served by GitHub Pages from the `gh-pages` branch of this repository, so the deployed files are a copy of the same files that live on `main`. The script that publishes them is in the repository:

~~~
scripts/publish.sh
~~~

It copies `index.html`, `styles.css`, `src/` and `assets/` onto the `gh-pages` branch, commits and pushes it, and does nothing when the site is already current. GitHub Pages then rebuilds and the site is live within a minute or so.

There is no build step, no bundler and no dependency to install before deploying, because there is nothing to compile: the browser loads the same files that are in the repository.

## Running it locally

~~~
npm test          # runs the test suite with the Node built-in runner
npm start         # serves the folder at http://localhost:4173
~~~

Any static file server works. The app must be served over HTTP rather than opened as a file, because it uses JavaScript modules.

## Tests

The test suite covers the task model and the store: creating tasks and rejecting empty titles, completing and reopening, editing, deleting, filtering, clearing completed tasks, persistence across a reload, recovery from corrupt stored data, the export and import round trip, rejection of files that are not a task list, and subscriber notification.

~~~
npm test
~~~

## Project layout

~~~
index.html          the page structure
styles.css           the styles, light and dark
src/store.js         task model, persistence, filters, import and export
src/app.js           rendering and events
tests/store.test.js  the test suite
scripts/serve.js     a tiny static server for local preview
~~~

## What is deliberately out of scope

There is no account, no server and no network call. There is no sync between devices and no collaboration, because the warm-up is about shipping a working, reviewable web application, not about building a service. Multi-user features are deliberately left for the DxIntel build, where they would need real identity, real authorisation and a real data agreement behind them.
