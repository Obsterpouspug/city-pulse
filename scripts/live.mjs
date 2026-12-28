// Run by the scheduled GitHub job: writes metro.json and planes.json into the folder given.
// If one feed fails, its previous file (already in the folder) is left alone.
import fs from 'node:fs'; import path from 'node:path'; import { loadMetro } from '../metro.mjs'; import { loadPlanes } from '../planes.mjs';
const out = process.argv[2]; if (!out) throw Error('Give a folder'); fs.mkdirSync(out, { recursive: true }); let ok = 0;
for (const [name, load] of [['metro', () => loadMetro(true)], ['planes', loadPlanes]]) try { const data = await load(); if (data.missing) throw Error('PRIM_TOKEN is not set'); const s = JSON.stringify({ at: Date.now(), data }); fs.writeFileSync(path.join(out, name + '.json'), s); ok++; console.log(name, (data.trains ?? data).length, 'items', Math.round(s.length / 1024), 'KB'); } catch (e) { console.error(name, 'failed:', e.message); }
if (!ok) process.exit(1);
