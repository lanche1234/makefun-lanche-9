import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Byte-level bracket checker. Only LF (0x0A) terminates a line; only ( ) [ ] { } count.
const CLASS = new Int8Array(256);
CLASS[40] = 1;  // (
CLASS[91] = 2;  // [
CLASS[123] = 3; // {
CLASS[41] = -1; // )
CLASS[93] = -2; // ]
CLASS[125] = -3; // }

// ASCII literals: "true\n" = 116,114,117,101,10 and "false\n" = 102,97,108,115,101,10.
function checkBuffer(buf) {
  // Worst case is empty lines: 1 input byte (LF) -> 4 output bytes ("true\n").
  const out = Buffer.allocUnsafe(buf.length * 4 + 64);
  let stack = new Uint8Array(65536);
  let opos = 0;
  let sp = 0;
  let bad = false;
  const n = buf.length;

  for (let i = 0; i < n; i++) {
    const b = buf[i];
    if (b === 10) {
      if (!bad && sp !== 0) bad = true;
      if (bad) {
        out[opos++] = 102; out[opos++] = 97; out[opos++] = 108;
        out[opos++] = 115; out[opos++] = 101; out[opos++] = 10;
      } else {
        out[opos++] = 116; out[opos++] = 114; out[opos++] = 117;
        out[opos++] = 101; out[opos++] = 10;
      }
      sp = 0;
      bad = false;
      continue;
    }
    if (bad) continue;
    const t = CLASS[b];
    if (t > 0) {
      if (sp === stack.length) {
        const next = new Uint8Array(stack.length * 2);
        next.set(stack);
        stack = next;
      }
      stack[sp++] = t;
    } else if (t < 0) {
      if (sp === 0 || stack[sp - 1] !== -t) {
        bad = true;
      } else {
        sp--;
      }
    }
  }

  // Defensive: if a final line lacked a trailing LF, still answer it.
  if (sp !== 0 || bad || (n > 0 && buf[n - 1] !== 10)) {
    if (sp !== 0 || bad) {
      out[opos++] = 102; out[opos++] = 97; out[opos++] = 108;
      out[opos++] = 115; out[opos++] = 101; out[opos++] = 10;
    } else {
      out[opos++] = 116; out[opos++] = 114; out[opos++] = 117;
      out[opos++] = 101; out[opos++] = 10;
    }
  }

  // Exact slice view so writeFileSync writes only the produced bytes.
  return out.subarray(0, opos);
}

const inDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });

const names = readdirSync(inDir).filter((f) => f.endsWith('.in')).sort();
for (const name of names) {
  const id = name.slice(0, -3);
  const result = checkBuffer(readFileSync(join(inDir, name)));
  writeFileSync(join(outDir, `${id}.out`), result);
}
