import { createWorker, OEM, PSM } from 'tesseract.js';
export async function readPages(
  files: File[],
  language: 'eng' | 'hin' | 'ben',
  progress: (s: string) => void,
  prepare: (f: File) => Promise<Blob>,
  uncertain?: (index: number) => void,
) {
  progress('Loading the scanner…');
  const languages = language === 'eng' ? 'eng' : 'eng+' + language;
  let page = 0;
  const starting = createWorker(languages, OEM.LSTM_ONLY, {
    workerPath: '/assets/ocr-worker-v7.js',
    corePath: '/assets/ocr-core-v7.js',
    langPath: '/assets',
    workerBlobURL: false,
    cacheMethod: 'none',
    errorHandler: () => {},
    logger: (m) => {
      if (m.status === 'recognizing text')
        progress(
          'Reading page ' +
            page +
            ' of ' +
            files.length +
            ' · ' +
            Math.round(100 * m.progress) +
            '%',
        );
    },
  });
  let timeout: number | undefined;
  const failure = new Promise<never>((_, reject) => {
    timeout = window.setTimeout(
      () =>
        reject(
          Error(
            'The scanner could not load. Check your connection and try again.',
          ),
        ),
      45000,
    );
  });
  const worker = await Promise.race([starting, failure])
    .catch((error) => {
      void starting.then((w) => w.terminate()).catch(() => {});
      throw error;
    })
    .finally(() => window.clearTimeout(timeout));
  const pages: string[] = [];
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    for (const file of files) {
      page++;
      try {
        const image = await prepare(file);
        const { data } = await worker.recognize(image);
        if (data.confidence < 70) uncertain?.(page - 1);
        pages.push(data.text.trim());
      } catch {
        pages.push('');
      }
    }
    return pages;
  } finally {
    await worker.terminate();
  }
}
