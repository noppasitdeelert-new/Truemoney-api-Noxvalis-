#!/usr/bin/env node
/**
 * Downloads Tesseract traineddata (Thai + English) so the container can run OCR
 * without reaching the CDN at runtime.
 *
 *   node scripts/fetch-ocr-data.mjs [outputDir]
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const BASE = process.env.OCR_DATA_BASE ?? 'https://tessdata.projectnaptha.com/4.0.0';
const LANGS = (process.env.OCR_LANG ?? 'tha+eng').split('+').filter(Boolean);
const outDir = path.resolve(process.argv[2] ?? process.env.OCR_LANG_PATH ?? './ocr-data');

async function download(lang) {
  const target = path.join(outDir, `${lang}.traineddata.gz`);
  try {
    const stat = await fs.stat(target);
    if (stat.size > 1024) {
      console.log(`[ocr] ${lang}: already present (${stat.size} bytes)`);
      return true;
    }
  } catch {
    /* not cached yet */
  }

  const url = `${BASE}/${lang}.traineddata.gz`;
  console.log(`[ocr] downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(target, buffer);
  console.log(`[ocr] ${lang}: saved ${buffer.length} bytes`);
  return true;
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  for (const lang of LANGS) {
    try {
      await download(lang);
    } catch (err) {
      console.warn(
        `[ocr] could not download "${lang}" (${err.message}). ` +
          'The API will fall back to the tesseract.js CDN at runtime.',
      );
    }
  }
}

main().catch((err) => {
  console.error('[ocr] fetch failed:', err.message);
  process.exitCode = 0; // never block a container build
});
