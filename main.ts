import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const LF = 0x0a;
const QUOTE = 0x22;
const COMMA = 0x2c;
const ASCII_ZERO = 0x30;

function solveBuffer(buf: Buffer): Buffer {
  const n = buf.length;
  let cap = Math.max(2097152, n + 65536);
  let out = Buffer.allocUnsafe(cap);
  let pos = 0;

  let inQuotes = false;
  let fields = 1;

  for (let i = 0; i < n; i++) {
    const b = buf[i];
    if (b === LF) {
      if (pos + 16 > cap) {
        cap *= 2;
        const grown = Buffer.allocUnsafe(cap);
        out.copy(grown, 0, 0, pos);
        out = grown;
      }
      if (fields < 10) {
        out[pos] = ASCII_ZERO + fields;
        pos++;
      } else {
        let v = fields;
        let digits = 1;
        let tmp = v;
        while (tmp >= 10) {
          digits++;
          tmp = (tmp / 10) | 0;
        }
        pos += digits;
        for (let d = pos - 1; d >= pos - digits; d--) {
          out[d] = ASCII_ZERO + (v % 10);
          v = (v / 10) | 0;
        }
      }
      out[pos] = LF;
      pos++;
      fields = 1;
      inQuotes = false;
    } else if (b === QUOTE) {
      if (inQuotes) {
        if (i + 1 < n && buf[i + 1] === QUOTE) {
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        inQuotes = true;
      }
    } else if (b === COMMA) {
      if (!inQuotes) {
        fields++;
      }
    }
  }

  return out.subarray(0, pos);
}

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outputDir, { recursive: true });

const names = readdirSync(inputDir).filter((name) => name.endsWith('.in')).sort();
for (const name of names) {
  const id = name.slice(0, -3);
  const data = readFileSync(join(inputDir, name));
  const answer = solveBuffer(data);
  writeFileSync(join(outputDir, id + '.out'), answer);
}
