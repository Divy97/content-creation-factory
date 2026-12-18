#!/usr/bin/env node
// Run this in your own terminal, never through a chat. The key is typed hidden or piped on stdin.
import { KEY_NAMES, saveKey } from './keys.mjs';

const name = process.argv[2];
if (!KEY_NAMES.includes(name)) {
  console.error(`usage: node setup-key.mjs <${KEY_NAMES.join('|')}>   (type the key when asked, or pipe it on stdin)`);
  process.exit(2);
}

function readHidden(prompt) {
  return new Promise((resolve, reject) => {
    const { stdin, stderr } = process;
    let buf = '';
    stderr.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const finish = (fn, v) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off('data', onData);
      stderr.write('\n');
      fn(v);
    };
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return finish(resolve, buf);
        if (ch === '\u0003') return finish(reject, new Error('cancelled'));
        buf = ch === '\u007f' ? buf.slice(0, -1) : buf + ch;
      }
    };
    stdin.on('data', onData);
  });
}

async function readStdin() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

try {
  const value = process.stdin.isTTY ? await readHidden(`${name} (input is hidden): `) : await readStdin();
  const file = saveKey(name, value.trim());
  console.log(`saved ${name} to ${file}`);
} catch (e) {
  console.error(`could not save ${name}: ${e.message}`);
  process.exit(1);
}
