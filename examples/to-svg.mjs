// node examples/to-svg.mjs file.jodnotes [page number]   — prints one page as SVG
import { readFile } from 'node:fs/promises';
import { readJodnotes } from '../lib/jodnotes.mjs';
import { pageToSvg } from './page-to-svg.mjs';

const { pages, files } = await readJodnotes(await readFile(process.argv[2]));
console.log(pageToSvg(pages[Number(process.argv[3] ?? 1) - 1], files));
