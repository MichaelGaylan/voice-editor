# Voice editor

Build character voices by blending free, open-source [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) voices, then tune speed, pitch, pauses and warmth.

- Runs fully in the browser: no server, no account, no cost.
- `voices/`: the 28 English Kokoro voice files, hosted here (our own copy).
- `vendor/kokoro.web.js`: kokoro-js 1.2.1 (Apache-2.0), see `vendor/KOKORO-JS-LICENSE`.
- The Kokoro model (about 90 MB) downloads once from Hugging Face on first play and is cached by the browser.

## The Windows program
`desktop/` turns this same page into an installed Windows program (Electron). It carries the voice engine and all voices, so it works with no internet.

- Every push that touches the app builds the installer on GitHub (`.github/workflows/desktop.yml`), installs it over the version before, makes a voice with it, double-clicks a voice project, and puts it on a draft release.
- To run it from source: `cd desktop`, `npm ci`, `npm run prepare-files`, `npm start`.
- To bring characters over from the web version: press **Save my voices to a file** there, then **Open** in the program.
- The installer isn't code-signed, so Windows shows a blue "Windows protected your PC" box the first time: **More info**, then **Run anyway**.

### Voice projects
Each piece of work is one **.voices** file with all of its characters, their voices, My voices and How to say names.

- Double-click the file and Voice Editor opens with it. Without a double-click, the program opens the project from last time.
- **Save** (Ctrl+S) writes back to the same file. **Save as** (Ctrl+Shift+S) makes another one, **Open** (Ctrl+O) and **New** (Ctrl+N) ask first when there are changes that aren't saved.
- The first Save suggests `My Work\Voices` on the first drive that has a `My Work` folder, or else `Documents\My voices`.
- Characters from version 1.2.0 and before are still there after the update. Press **Save** once to put them in a file. An older `my-voices.json` opens with **Open**; the first Save makes a .voices file and leaves the old one alone.
- If the computer stops before you saved, the changes are back at the next start.
- **Save my voices to a file** still makes the `my-voices.json` that the video editor takes.
- For developers: a .voices file is the same JSON as `my-voices.json`, plus `use` (the saved voice a character uses) and `open` (who was on screen). `desktop/files.js` reads and writes the files; the page never sees where they are. `npm run test-files` tests all of this.

## How blending works
Each Kokoro voice is a table of style numbers. A blend such as Heart 60% + Puck 40% is the weighted average of those tables, so the model speaks one new voice. The first voice sets the accent (American or British).

Each line is made by `vendor/speak.js`, the same speaking code as the [video editor](https://github.com/MichaelGaylan/video-editor), so a voice sounds here as it will in a film. That file is built from the video editor's `voice/src/`; its README says how. It contains phonemizer (Apache-2.0) with eSpeak NG (GPL v3), as `vendor/kokoro.web.js` does. **Before selling or sharing:** eSpeak NG must be replaced or cleared by an attorney.

## Using the voices in a film
1. Name each character as in the script.
2. Press **Save my voices to a file**.
3. Drop `my-voices.json` and the script on the video editor, together or one after the other. Each character's lines are made in its voice.
