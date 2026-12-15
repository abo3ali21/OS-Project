import fs from 'node:fs';
import path from 'node:path';
import { PROGRAMS, type Language, type ProgramKey } from './metrics.ts';

export interface SourceFileEntry {
  key: ProgramKey;
  filename: string;
  label: string;
  lang: Language;
  threads: 1 | 2 | 4;
  apiNotes: string;
  code: string;
}

const ROOT_DIR = process.cwd();
const C_DIR = path.join(ROOT_DIR, 'C project');
const JAVA_SRC_DIR = path.join(ROOT_DIR, 'Java project', 'untitled', 'src');

function resolveCSequentialFilename(): string {
  const defaultName = 'Prime Counting \u2013 C Sequential.c';
  if (fs.existsSync(path.join(C_DIR, defaultName))) {
    return defaultName;
  }
  if (fs.existsSync(C_DIR)) {
    const match = fs
      .readdirSync(C_DIR)
      .find((f) => f.endsWith('.c') && /seq|counting/i.test(f) && !/thread/i.test(f));
    if (match) return match;
  }
  return defaultName;
}

function getFileDetails(lang: Language, threads: 1 | 2 | 4): {
  dir: string;
  filename: string;
  apiNotes: string;
} {
  if (lang === 'C') {
    if (threads === 1) {
      return {
        dir: C_DIR,
        filename: resolveCSequentialFilename(),
        apiNotes: 'Single-threaded baseline · Trial division up to √n',
      };
    }
    return {
      dir: C_DIR,
      filename: threads === 2 ? 'prime_2_threads.c' : 'prime_4_threads.c',
      apiNotes: `POSIX Threads (pthread.h) · ${threads} worker threads · Disjoint range partitioning`,
    };
  }

  if (threads === 1) {
    return {
      dir: JAVA_SRC_DIR,
      filename: 'PrimeCountingSequential.java',
      apiNotes: 'Single-threaded baseline · Trial division up to √n',
    };
  }
  return {
    dir: JAVA_SRC_DIR,
    filename: threads === 2 ? 'PrimeCounting2.java' : 'PrimeCounting4.java',
    apiNotes: `java.lang.Thread (extends Thread) · ${threads} worker threads · start() & join()`,
  };
}

function loadSourceFiles(): SourceFileEntry[] {
  return PROGRAMS.map((prog) => {
    const { dir, filename, apiNotes } = getFileDetails(prog.lang, prog.threads);
    const fullPath = path.join(dir, filename);
    const code = fs.existsSync(fullPath)
      ? fs.readFileSync(fullPath, 'utf-8')
      : `// Source file not found at: ${fullPath}`;

    return {
      key: prog.key,
      filename,
      label: prog.label,
      lang: prog.lang,
      threads: prog.threads,
      apiNotes,
      code,
    };
  });
}

export const SOURCE_FILES: readonly SourceFileEntry[] = loadSourceFiles();