// Runs beside the window, so the program stays quick while a voice is made. One line at a time.
const { load } = require('./engine');
const port = process.parentPort, [dir, threads] = process.argv.slice(2);
const engine = load(dir, +threads);
let last = Promise.resolve(), stopped = 0;
port.on('message', ({ data: m }) => {
  if (m.stop) { stopped = m.stop; return; }
  last = last.then(async () => {
    const gone = () => stopped >= m.id;
    try {
      if (m.line.sing) return port.postMessage({ id: m.id, sound: await engine.sing(m.line.sing) });
      if (m.line.who) return port.postMessage({ id: m.id, sound: await engine.who(m.line.who) }); // Stop is about speaking only
      if (gone()) return port.postMessage({ id: m.id, sound: null });
      port.postMessage({ id: m.id, sound: await engine.say(m.line, part => port.postMessage({ id: m.id, part }), gone) });
    } catch (e) { port.postMessage({ id: m.id, wrong: e.message || String(e) }); }
  });
});
