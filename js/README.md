# The app's scripts

`index.html` loads these in order. There is no build step: each file is a plain script, and all of them share one scope.
A function, `const` or `let` at the top of one file can be used in any other, once that file has loaded.

| File | What's in it |
|---|---|
| `theory.js` | Notes, intervals, scales, chords, tunings, the strings of the neck, the built-in sounds' list |
| `state.js` | Settings and what's on the neck, saved in this browser; saved setups and shared links; layer helpers |
| `audio.js` | The plucked string, recorded guitar and bass sounds, the scale player, phrases |
| `tab.js` | Tabs and tracks: the model (reading saved tabs), tracks, clips, plugins, keys, drums, export, the tab editor |
| `engine.js` | The sound engine: the transport, tbStart / tbStop, each lane's chain into the Master, envelope curves, reverb rooms |
| `mixer.js` | The mixer (a lane's settings, the Mixer fold, live sliders) and the Effects fold: pedalboard, pedals, envelopes |
| `tempo.js` | `Tempo`: the tempo map (changes and ramps): ticks to seconds and back for everything that plays; the Tempo row |
| `arrange.js` | The arrangement: track headers (mute, solo, arm, volume, meters), the transport's Song / Track and position |
| `neckmotion.js` | `NeckMotion`: notes slide to their new places when the neck redraws the same kind of picture (new root, scale, position) |
| `neck.js` | Chord names, and drawing the screen: toolbar, neck, layers, chord finder, circle of fifths |
| `voicings.js` | Chord positions and voicings, the Pinboard, the Looper |
| `practice.js` | Metronome, fretboard quiz, heatmap, backing loop, composing, practice log, review, guides, Today |
| `mic.js` | The microphone: tuner, tempo test, mic timing, Time Check, takes |
| `session.js` | Practice lessons and sessions |
| `studio.js` | Lossless recording (the recorder worklet, WAV files), keeping recordings safe, project files |
| `record.js` | Recording onto tracks: regions, loop and punch recording, take stacks, arming and monitoring |
| `clipedit.js` | Clip editing: split, repeat, fades, copy, trim |
| `shortcuts.js` | Studio keyboard shortcuts, and the list of them (?) |
| `tabselect.js` | `SheetSel`: selecting tab columns by hand: drag with a mouse; double-tap and slide with a finger |
| `aimport.js` | Audio files onto audio tracks: picked, or dropped on the studio |
| `groove.js` | A track's feel: swing and humanize as it plays; quantize for keys notes |
| `midi.js` | A MIDI keyboard on keys tracks: played live, entered at the cursor, recorded |
| `sends.js` | `Sends`: the shared reverb and delay returns, and each track's sends to them |
| `groups.js` | `Groups`: track groups: one fader, mute and solo for several tracks |
| `sections.js` | `Sections`: song sections (Verse, Chorus): marked over the tracks; jump, loop, duplicate, move, delete, add bars |
| `synth.js` | The built-in synth for keys tracks: presets and knobs |
| `samples.js` | `Sampled`: the recorded piano and string section for keys tracks |
| `mixdown.js` | Finishing a song: the master's limiter and loudness meter, the recording delay, stems |
| `livebounce.js` | `LiveBounce`: plugins in the export: a real-time bounce of the mix (or stems) when a plugin is heard |
| `triads.js` | `Triads`: close-voiced triads on each group of three strings, every inversion: the Explore view on a chord or triad-arpeggio layer, and the Build the triad quiz |
| `chordquiz.js` | `ChordQuiz`: the Name the chord quiz: a shape on the neck, named from four choices or built from buttons / typed |
| `mastery.js` | `Mastery`: mastering the neck: a level per fret (notes, intervals, chord roots) or area (scale positions) from what's recorded, drawn on the neck, and Work on the gaps |
| `main.js` | The main redraw, and events |
| `sync.js` | Sync with Google Drive, and starting up (the last lines run once everything is loaded) |

Three rules keep this working:

- **Code that runs while a file loads** (not inside a function) can only use what earlier files, or earlier lines of
  its own file, have defined. Functions are only hoisted within their own file. Startup work that needs everything
  belongs at the end of `sync.js`.
- **No top-level name may clash with a browser global** (`focus`, `open`, `name`, `top`...): the scope is shared with
  every script on the page, the browser's included.
- **A new file keeps its names to itself.** Build it inside one object named after the file, and return only what
  other files need: `const Groups = (() => { ... return {of, vol, html, act}; })();`, called as `Groups.vol(T, L)`.
  Its helpers stay private, so a new file can only clash by its one name. (`sends.js` and `groups.js` are the
  examples. Older files keep their loose names: rename them only when moving code anyway.)
  One exception: a `...Clean` function that reads saved tabs runs while `tab.js` loads, so it lives in `tab.js`.

When adding a file, add it to `index.html` and to the list in `sw.js` (kept for offline use).
