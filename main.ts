import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
for (const f of readdirSync(process.env.MAKEFUN_INPUT_DIR)) writeFileSync(`${process.env.MAKEFUN_OUTPUT_DIR}/${f.slice(0, -3)}.out`, readFileSync(`${process.env.MAKEFUN_INPUT_DIR}/${f}`, 'utf8').replace(/([^\n])([^\n])?/gu, '$2$1'))
