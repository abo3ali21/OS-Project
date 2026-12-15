export type ProgramKey = 'c_seq' | 'c_t2' | 'c_t4' | 'j_seq' | 'j_t2' | 'j_t4';
export type Language = 'C' | 'Java';

export interface ProgramSpec {
  key: ProgramKey;
  label: string;
  lang: Language;
  threads: 1 | 2 | 4;
}

export interface ProgramResult {
  key: ProgramKey;
  label: string;
  lang: Language;
  threads: 1 | 2 | 4;
  time: number;
  times: number[];
  count: number;
}

export interface ThreadMetric {
  speedup: number;
  efficiency: number;
}

export interface AmdahlEntry {
  threads: number;
  speedup: number;
  alpha: number;
}

export interface AmdahlSummary {
  alpha: number;
  max_speedup: number;
  theoretical: Record<string, number>;
}

export interface ExplanationItem {
  title: string;
  body: string;
}

export interface BenchmarkResponse {
  n: number;
  repeats: number;
  results: Record<ProgramKey, ProgramResult>;
  metrics: Partial<Record<ProgramKey, ThreadMetric>>;
  amdahl: Partial<Record<Language, AmdahlSummary>>;
  correctness: {
    match: boolean;
    count: number;
  };
  outputs: Record<ProgramKey, string>;
  explanations: ExplanationItem[];
}

export const MAX_LIMIT_N = 10_000_000;
export const MAX_OUTPUT_CHARS = 15_000;

export const PROGRAMS: readonly ProgramSpec[] = [
  { key: 'c_seq', label: 'C Sequential', lang: 'C', threads: 1 },
  { key: 'c_t2', label: 'C 2 Threads', lang: 'C', threads: 2 },
  { key: 'c_t4', label: 'C 4 Threads', lang: 'C', threads: 4 },
  { key: 'j_seq', label: 'Java Sequential', lang: 'Java', threads: 1 },
  { key: 'j_t2', label: 'Java 2 Threads', lang: 'Java', threads: 2 },
  { key: 'j_t4', label: 'Java 4 Threads', lang: 'Java', threads: 4 },
];

export function isPrime(n: number): boolean {
  if (n < 2) {
    return false;
  }
  for (let i = 2; i * i <= n; i++) {
    if (n % i === 0) {
      return false;
    }
  }
  return true;
}

export function partitionRanges(
  n: number,
  numThreads: number,
): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  if (n < 2 || numThreads < 1) {
    for (let i = 0; i < Math.max(0, numThreads); i++) {
      ranges.push({ start: 2, end: 1 });
    }
    return ranges;
  }
  const totalNumbers = n - 1;
  for (let i = 0; i < numThreads; i++) {
    const start = 2 + Math.floor((totalNumbers * i) / numThreads);
    const end = 1 + Math.floor((totalNumbers * (i + 1)) / numThreads);
    ranges.push({ start, end });
  }
  return ranges;
}

export function validateBenchmarkInput(
  rawN: unknown,
  rawRepeats: unknown,
): { ok: true; n: number; repeats: number } | { ok: false; error: string } {
  const n = typeof rawN === 'number' ? rawN : Number(rawN);
  const repeatsRaw =
    rawRepeats === undefined || rawRepeats === null || rawRepeats === ''
      ? 3
      : typeof rawRepeats === 'number'
        ? rawRepeats
        : Number(rawRepeats);

  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1) {
    return { ok: false, error: 'Limit N must be a whole number >= 1.' };
  }
  if (n > MAX_LIMIT_N) {
    return {
      ok: false,
      error: `Limit N must be <= ${MAX_LIMIT_N.toLocaleString()} for browser benchmarks.`,
    };
  }
  if (!Number.isFinite(repeatsRaw) || !Number.isInteger(repeatsRaw) || repeatsRaw < 1 || repeatsRaw > 10) {
    return { ok: false, error: 'Repeats must be a whole number between 1 and 10.' };
  }
  return { ok: true, n, repeats: repeatsRaw };
}

const TIME_RE = /Execution Time:\s*([\d.]+)\s*seconds/;
const COUNT_RE = /Total prime numbers:\s*(\d+)/;

export function parseProgramOutput(
  output: string,
): { time: number; count: number } | null {
  const mTime = TIME_RE.exec(output);
  const mCount = COUNT_RE.exec(output);
  if (!mTime || !mCount) {
    return null;
  }
  const time = Number.parseFloat(mTime[1]);
  const count = Number.parseInt(mCount[1], 10);
  if (!Number.isFinite(time) || !Number.isInteger(count)) {
    return null;
  }
  return { time, count };
}

export function formatProgramOutput(
  n: number,
  primeFlags: Uint8Array,
  threads: number,
  executionTime: number,
  runtimeNote?: string,
): { count: number; output: string } {
  let count = 0;
  const tailChunks: string[] = [];
  let line = '';
  let tailLen = 0;

  for (let i = 2; i <= n; i++) {
    if (primeFlags[i]) {
      count++;
      line += `${i} `;
      if (count % 10 === 0) {
        line += '\n';
        tailChunks.push(line);
        tailLen += line.length;
        line = '';
        while (tailLen > MAX_OUTPUT_CHARS && tailChunks.length > 1) {
          const dropped = tailChunks.shift();
          if (dropped) tailLen -= dropped.length;
        }
      }
    }
  }
  if (line.length > 0) {
    tailChunks.push(line);
  }

  const header = `Enter the limit (N): ${n}\n\nPrime numbers from 1 to ${n}:\n`;
  const noteLine = runtimeNote ? `\n[${runtimeNote}]\n` : '';
  const summary =
    `\n\nTotal prime numbers: ${count}\n` +
    `Number of threads: ${threads}\n` +
    `Execution Time: ${executionTime.toFixed(6)} seconds\n` +
    noteLine;

  const full = header + tailChunks.join('') + summary;
  const output = full.length > MAX_OUTPUT_CHARS ? full.slice(-MAX_OUTPUT_CHARS) : full;
  return { count, output };
}

export function computeMetrics(
  results: Record<ProgramKey, { time: number; count: number }>,
): {
  metrics: Partial<Record<ProgramKey, ThreadMetric>>;
  amdahlRaw: Partial<Record<Language, AmdahlEntry[]>>;
} {
  const metrics: Partial<Record<ProgramKey, ThreadMetric>> = {};
  const amdahlRaw: Partial<Record<Language, AmdahlEntry[]>> = {};

  for (const lang of ['C', 'Java'] as const) {
    const seq = PROGRAMS.find((p) => p.lang === lang && p.threads === 1);
    if (!seq) continue;
    const tSeq = results[seq.key].time;

    for (const p of PROGRAMS) {
      if (p.lang !== lang || p.threads <= 1) continue;
      const t = results[p.key].time;
      const speedup = t > 0 ? tSeq / t : Number.NaN;
      const efficiency = (speedup / p.threads) * 100.0;
      metrics[p.key] = { speedup, efficiency };

      if (Number.isFinite(speedup) && speedup > 0) {
        const alpha = (p.threads / speedup - 1.0) / (p.threads - 1);
        const list = amdahlRaw[lang] ?? [];
        list.push({ threads: p.threads, speedup, alpha });
        amdahlRaw[lang] = list;
      }
    }
  }

  return { metrics, amdahlRaw };
}

export function amdahlSummary(entries: AmdahlEntry[] | undefined): AmdahlSummary | null {
  if (!entries || entries.length === 0) {
    return null;
  }
  const alphas = entries.map((e) => e.alpha).filter((a) => a > 0 && a < 1);
  if (alphas.length === 0) {
    return null;
  }
  const alpha = alphas.reduce((sum, v) => sum + v, 0) / alphas.length;
  const theoretical: Record<string, number> = {};
  for (const entry of entries) {
    theoretical[String(entry.threads)] = entry.threads / (1 + alpha * (entry.threads - 1));
  }
  return {
    alpha,
    max_speedup: 1.0 / alpha,
    theoretical,
  };
}

export function buildExplanations(
  res: Record<ProgramKey, ProgramResult>,
  met: Partial<Record<ProgramKey, ThreadMetric>>,
  amd: Partial<Record<Language, AmdahlSummary>>,
): ExplanationItem[] {
  const exp: ExplanationItem[] = [];
  const t = (k: ProgramKey) => res[k].time;
  const s = (k: ProgramKey) => met[k]?.speedup;
  const e = (k: ProgramKey) => met[k]?.efficiency;

  // 1. Sequential C vs Java
  const cSeq = t('c_seq');
  const jSeq = t('j_seq');
  const diff = cSeq > 0 ? ((jSeq - cSeq) / cSeq) * 100 : 0;

  if (cSeq < jSeq) {
    exp.push({
      title: 'C vs Java (sequential)',
      body:
        `C finished the same work ${Math.abs(diff).toFixed(0)}% faster than Java. ` +
        'C compiles directly to machine code, while Java runs on a managed JIT runtime: ' +
        'bytecode is interpreted/JIT-compiled, adds bounds checks, ' +
        'and requires warm-up time. For short CPU-bound loops like ' +
        'prime counting, this overhead is visible.',
    });
  } else {
    exp.push({
      title: 'C vs Java (sequential)',
      body:
        `Java was ${Math.abs(diff).toFixed(0)}% faster than C here. JIT compilation ` +
        'can produce very tight machine code after warm-up, and results ' +
        'vary between runs — increase Repeats for a steadier average.',
    });
  }

  // 2. Speedup quality per language
  const langPairs: Array<[Language, ProgramKey, ProgramKey]> = [
    ['C', 'c_t2', 'c_t4'],
    ['Java', 'j_t2', 'j_t4'],
  ];

  for (const [lang, , k4] of langPairs) {
    const s4 = s(k4);
    const e4 = e(k4);
    if (s4 === undefined || !Number.isFinite(s4) || e4 === undefined) {
      continue;
    }
    const pct = (s4 / 4) * 100;
    let verdict: string;
    if (s4 < 1.3) {
      verdict =
        'almost no gain from parallelism. The workload is too small: ' +
        'thread creation + scheduling cost about as much as the work ' +
        'itself. Increase N to see real speedup.';
    } else if (s4 < 2.6) {
      verdict =
        'moderate gain, well below the ideal 4x. Fixed costs ' +
        '(thread creation, joining, cache contention on the shared ' +
        'flags array) eat a large share of the theoretical gain at ' +
        'this problem size.';
    } else {
      verdict =
        'solid gain. The cores are doing real parallel work; the gap ' +
        'to the ideal 4x is the usual parallel overhead.';
    }
    exp.push({
      title: `${lang} parallel efficiency`,
      body:
        `With 4 threads ${lang} reached ${s4.toFixed(2)}x speedup ` +
        `(${pct.toFixed(0)}% of ideal, efficiency = ${e4.toFixed(0)}%). ${verdict}`,
    });
  }

  // 3. Shared data note
  exp.push({
    title: 'How shared data is handled',
    body:
      'The range [2..N] is split into disjoint chunks, one per thread, and ' +
      'each thread writes only its own positions of the shared primeFlags ' +
      'array. Because no two threads write the same element, no mutex/lock ' +
      'is needed — this avoids synchronization cost and still yields one ' +
      'combined result after join().',
  });

  // 4. Amdahl's Law
  for (const lang of ['C', 'Java'] as const) {
    const a = amd[lang];
    if (a) {
      exp.push({
        title: `Amdahl's Law (${lang})`,
        body:
          `Fitting the measured speedups gives a serial fraction ` +
          `alpha = ${a.alpha.toFixed(3)} (${(a.alpha * 100).toFixed(1)}% of the run ` +
          `is not parallelized), so the maximum possible speedup is ` +
          `1/alpha = ${a.max_speedup.toFixed(2)}x no matter how many ` +
          `threads you add. Measured speedup is close to this bound, ` +
          `confirming Amdahl's prediction.`,
      });
    }
  }

  return exp;
}
