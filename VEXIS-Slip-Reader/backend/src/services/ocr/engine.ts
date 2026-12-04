import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { createWorker, type Worker } from 'tesseract.js';
import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';

export interface OcrResult {
  text: string;
  confidence: number;
  engine: string;
  variant: 'standard' | 'threshold' | 'scaled';
  durationMs: number;
}

let workerPromise: Promise<Worker> | null = null;

function resolveLangPath(): string | undefined {
  if (!env.OCR_LANG_PATH) return undefined;
  const dir = path.resolve(env.OCR_LANG_PATH);
  const langs = env.OCR_LANG.split('+').filter(Boolean);
  const hasAll = langs.every((lang) => fs.existsSync(path.join(dir, `${lang}.traineddata.gz`)));
  if (!hasAll) {
    logger.warn({ dir, langs }, 'OCR_LANG_PATH is set but traineddata is missing; falling back to CDN');
    return undefined;
  }
  return dir;
}

async function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    const langPath = resolveLangPath();
    logger.info({ langs: env.OCR_LANG, langPath: langPath ?? 'cdn' }, 'initialising OCR worker');
    workerPromise = createWorker(env.OCR_LANG, 1, {
      ...(langPath ? { langPath, gzip: true } : {}),
      cachePath: env.OCR_CACHE_DIR,
      errorHandler: (err) => logger.error({ err }, 'tesseract worker error'),
    });
  }
  return workerPromise;
}

export async function shutdownOcr(): Promise<void> {
  if (!workerPromise) return;
  try {
    const worker = await workerPromise;
    await worker.terminate();
  } catch {
    /* ignore */
  } finally {
    workerPromise = null;
  }
}

/**
 * Prepares the image for OCR. Phone screenshots frequently carry EXIF rotation,
 * low contrast and compression noise, so we normalise before recognition.
 */
async function prepare(buffer: Buffer, variant: 'standard' | 'threshold' | 'scaled'): Promise<Buffer> {
  let pipeline = sharp(buffer, { failOn: 'none' }).rotate().grayscale().normalize();

  if (variant === 'threshold') {
    pipeline = pipeline.sharpen().threshold(165);
  } else if (variant === 'scaled') {
    const meta = await sharp(buffer, { failOn: 'none' }).metadata();
    const width = meta.width ?? 1000;
    const target = Math.min(Math.max(Math.round(width * 1.6), 1200), 2600);
    pipeline = pipeline.resize({ width: target, kernel: 'lanczos3' }).sharpen({ sigma: 1.2 });
  } else {
    pipeline = pipeline.sharpen();
  }

  return pipeline.png().toBuffer();
}

async function run(worker: Worker, image: Buffer, variant: OcrResult['variant']): Promise<OcrResult> {
  const start = Date.now();
  const { data } = await worker.recognize(image);
  return {
    text: data.text ?? '',
    confidence: typeof data.confidence === 'number' ? data.confidence : 0,
    engine: `tesseract.js (${env.OCR_LANG})`,
    variant,
    durationMs: Date.now() - start,
  };
}

const MIN_USABLE_CONFIDENCE = 55;

export async function recognizeImage(buffer: Buffer): Promise<OcrResult> {
  const worker = await getWorker();

  const standardImage = await prepare(buffer, 'standard');
  const primary = await run(worker, standardImage, 'standard');

  const looksLikeSlip = /\d{2,}/.test(primary.text) && primary.text.trim().length > 20;
  if (primary.confidence >= MIN_USABLE_CONFIDENCE && looksLikeSlip) return primary;

  // Retry with an upscaled variant, then a binarised variant; keep the best.
  const candidates: OcrResult[] = [primary];
  try {
    candidates.push(await run(worker, await prepare(buffer, 'scaled'), 'scaled'));
  } catch (err) {
    logger.debug({ err }, 'scaled OCR variant failed');
  }
  try {
    candidates.push(await run(worker, await prepare(buffer, 'threshold'), 'threshold'));
  } catch (err) {
    logger.debug({ err }, 'threshold OCR variant failed');
  }

  candidates.sort((a, b) => score(b) - score(a));
  return candidates[0] ?? primary;
}

function score(result: OcrResult): number {
  const hasMoney = /\d+[.,]\d{2}/.test(result.text) ? 25 : 0;
  const hasDate = /\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}/.test(result.text) ? 20 : 0;
  const hasRef = /[A-Z0-9]{10,}/.test(result.text.toUpperCase()) ? 20 : 0;
  return result.confidence + hasMoney + hasDate + hasRef;
}
