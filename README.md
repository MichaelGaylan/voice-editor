# Voice editor

Build character voices by blending free, open-source [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) voices, then tune speed, pitch, pauses and warmth.

- Runs fully in the browser: no server, no account, no cost.
- `voices/`: the 28 English Kokoro voice files, hosted here (our own copy).
- `vendor/kokoro.web.js`: kokoro-js 1.2.1 (Apache-2.0), see `vendor/KOKORO-JS-LICENSE`.
- The Kokoro model (about 90 MB) downloads once from Hugging Face on first play and is cached by the browser.

## How blending works
Each Kokoro voice is a table of style numbers. A blend such as Heart 60% + Puck 40% is the weighted average of those tables, so the model speaks one new voice. The first voice sets the accent (American or British).

Pitch is made by generating at an adjusted speed and replaying at a different rate, so speed stays as set. Warmth adds low end and softens the highs. Pauses add silence after commas and sentences.
