# Tracker

Water, to-dos and quick notes, on the phone. Plain HTML, CSS and JavaScript:
no build step, nothing to install. Data stays on the phone (IndexedDB), with
backups to a file.

- Live: https://karasahmet2.github.io/tracker-app/
- Run it on the computer: open the folder in VS Code and start **Live Server**.
- Publish: VS Code **Commit**, then **Sync**.

## Files

| | |
|---|---|
| `index.html` | the page and the bottom tabs |
| `css/style.css` | every style, and the themes |
| `js/app.js` | start-up and the page addresses |
| `js/state.js` | the data while the app runs |
| `js/db.js` | the database on the phone |
| `js/water.js`, `js/calendar.js` | Water today, the log, the water calendar |
| `js/todo.js`, `js/todocal.js` | To-do list and its calendar |
| `js/notes.js`, `js/notescal.js` | Notes and their calendar |
| `js/calshell.js`, `js/habits.js` | the calendar frame shared by all three |
| `js/settings.js`, `js/backup.js`, `js/safety.js`, `js/themes.js`, `js/ui.js` | settings, backups, data safety, themes, small helpers |
| `js/config.js`, `sw.js` | the version number (keep both the same) and offline support |

## Updating

Raise the version in **both** `js/config.js` and `sw.js` (for example
`tracker-v11` → `tracker-v12`). That's how phones learn there's a new version.

## Update 11 · tracker-v11
- **Running and Workout moved to their own app, Training** (`/training-app/`).
  Your runs and workouts stay in this phone's database; the Training app
  copies them the first time it opens.
- **To-do**: a new tab. Each to-do is *Have to*, *Want to* or *Should*, can have
  a day, repeat every day or every week, and have a note. Ticking a repeating
  one moves it to its next day. Overdue, Today, Tomorrow, Later, No day, and a
  Done list. The to-do calendar shows a dot per to-do and goes into the future.
- Long-press the app icon for shortcuts to Water, To-do and Notes.
- Clean-up: tests and unused code and styles removed.

Earlier updates (1–10): water bottles and cups, the calendar, themes, editing
past days, running, notes, data safety and backups, settings page, other
drinks, workouts.
