# Voice editor

Build character voices by blending free, open-source [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) voices, then tune speed, pitch, pauses and warmth.

- Runs fully in the browser: no server, no account, no cost.
- `voices/`: the 28 English Kokoro voice files, hosted here (our own copy).
- `vendor/kokoro.web.js`: kokoro-js 1.2.1 (Apache-2.0), see `vendor/KOKORO-JS-LICENSE`.
- The Kokoro model (about 90 MB) downloads once from Hugging Face on first play and is cached by the browser.

## Which version you have
The version and build number are at the top, beside the name **Voice editor**, on the web page and in the Windows program. The program also shows the version in its title bar. Versions before 1.6.0 don't show it.

- For developers: each release changes the version in `index.html` (`id="ver"`, version and build), `desktop/package.json` and `desktop/package-lock.json`. The setup isn't built when `index.html` and `package.json` differ.

## Colors
Pick a **Theme** at the top right. **Classic** (light grey, like Windows) is the standard. The other themes have the same names and colors as in Camera Console, and **My own colors…** lets you pick five colors or paste them from a color swatch. The theme is remembered on this computer and isn't part of a voice project.

- For developers: `themes.js` has the colors. Everything else on the page is mixed from those five, so a new theme is one line.

## The Windows program
`desktop/` turns this same page into an installed Windows program (Electron). It carries the voice engine and all voices, so it works with no internet. Only the natural voices are fetched once, when asked for.

- Every push that touches the app builds the installer on GitHub (`.github/workflows/desktop.yml`), installs it over the version before, makes a voice with it, double-clicks a voice project, and puts it on a draft release.
- To run it from source: `cd desktop`, `npm ci`, `npm run prepare-files`, `npm start`.
- To bring characters over from the web version: press **Save my voices to a file** there, then **Open** in the program.
- The installer isn't code-signed, so Windows shows a blue "Windows protected your PC" box the first time: **More info**, then **Run anyway**.

### Natural voices
Each character speaks **Quick** (Kokoro, ready in a moment) or **Natural** ([Chatterbox](https://github.com/resemble-ai/chatterbox), more real but slower). Natural is in the Windows program only.

1. Pick a character and press **Natural** under **How it speaks**.
2. The first time, press **Get natural voices**: one free download of 1.5 GB. If it stops, press it again and it goes on where it was. After that, natural voices work without internet.
3. Type the test words and press **Play test**. The first one takes longer, because the voice has to open.
4. **Feeling** goes from calmer to stronger. **Another take** says the same words another way. **Download WAV** saves the take you heard.

- The natural voice copies the sound of the character's own blend and pitch. Speed, Pauses and Warmth work as before.
- A short line takes roughly 15 seconds on a 4-core computer. It uses about 3 GB of memory while it works, and gives it back after 10 minutes without use.
- **Talewright doesn't know the natural voice yet.** From `my-voices.json` it makes the quick voice. For a natural line in a film, use **Download WAV**.
- For developers: `desktop/natural/` has the engine, `files.json` pins every downloaded file by its SHA-256, and `split.py` says why the decoder is cut into parts. The files are the [ONNX version](https://huggingface.co/onnx-community/chatterbox-ONNX) of Chatterbox (MIT, see `CHATTERBOX-LICENSE`), kept in `%LOCALAPPDATA%\Voice Editor\natural-voice`. This version doesn't add Chatterbox's inaudible "made by AI" watermark. `npm run test-natural` tests all of it.

### Clone a voice
Drop a recording on **Clone a voice** (or anywhere in the window) and it becomes a new character. In the Windows program only, and it needs the natural voices.

- One person talking, without music: 5 to 10 seconds or more, 2 at least. WAV, MP3, M4A and videos work, and so do several short clips of one voice dropped together. The program keeps the best 10 seconds.
- **Natural** copies the recording itself. Its Pitch slider starts where the recording is.
- **Quick** gets the nearest blend of up to 4 Kokoro voices, found by trying about 20 of them (about a minute). It says how near that came. A blend can come very close to a voice that was made with Kokoro; a real person's voice will probably be further off.
- The recording is kept in the .voices file and in `my-voices.json`, so the voice also works on another computer. **Talewright** gets the blend from that file, not the copied voice.
- Only clone voices you may use: your own, or with the person's permission.
- For developers: `clone.js` picks the 10 seconds and looks for the blend. It compares voices with the part of Chatterbox that listens (192 numbers per voice), starting from `voices/known.json`, made by `desktop/natural/known.mjs`. `npm run test-clone` tests all of it.

### Voice projects
Each piece of work is one **.voices** file with all of its characters, their voices, My voices and How to say names.

- Double-click the file and Voice Editor opens with it. Without a double-click, the program opens the project from last time.
- **Save** (Ctrl+S) writes back to the same file. **Save as** (Ctrl+Shift+S) makes another one, **Open** (Ctrl+O) and **New** (Ctrl+N) ask first when there are changes that aren't saved.
- The first Save suggests `My Work\Voices` on the first drive that has a `My Work` folder, or else `Documents\My voices`.
- Characters from version 1.2.0 and before are still there after the update. Press **Save** once to put them in a file. An older `my-voices.json` opens with **Open**; the first Save makes a .voices file and leaves the old one alone.
- If the computer stops before you saved, the changes are back at the next start.
- **Save my voices to a file** still makes the `my-voices.json` that the video editor takes.
- For developers: a .voices file is the same JSON as `my-voices.json`, plus `use` (the saved voice a character uses), `natural`, `feeling` and `take` (only for characters with the natural voice), `sample` and `clips` (cloned voices and their recordings) and `open` (who was on screen). `desktop/files.js` reads and writes the files; the page never sees where they are. `npm run test-files` tests all of this.

## How blending works
Each Kokoro voice is a table of style numbers. A blend such as Heart 60% + Puck 40% is the weighted average of those tables, so the model speaks one new voice. The first voice sets the accent (American or British).

Each line is made by `vendor/speak.js`, the same speaking code as the [video editor](https://github.com/MichaelGaylan/video-editor), so a voice sounds here as it will in a film. That file is built from the video editor's `voice/src/`; its README says how. It contains phonemizer (Apache-2.0) with eSpeak NG (GPL v3), as `vendor/kokoro.web.js` does. **Before selling or sharing:** eSpeak NG must be replaced or cleared by an attorney.

## Using the voices in a film
1. Name each character as in the script.
2. Press **Save my voices to a file**.
3. Drop `my-voices.json` and the script on the video editor, together or one after the other. Each character's lines are made in its voice.
