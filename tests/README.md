# Tests

Browser tests for Fretboard Atlas. They load the whole app into headless Microsoft Edge, run `tests.js` against it, and print each check. No build step, no Node.

```powershell
powershell -File tests\run-tests.ps1
```

The last line gives the totals; failures are listed above it.

- `tests.js` — the checks. Each `run('name', ...)` block is one area of the app.
- `audio-hook.html` — wraps `AudioContext` so tests can see which sounds started, when, and how loud.
- `app-html.ps1` — inlines the app's CSS and JS into one page.
- `shots.ps1` — screenshots at given sizes, e.g. `.\tests\shots.ps1 -Shots @(@{name='phone'; w=390; h=844; js=''})`.

Generated files go in `tests/out/`, which git ignores.