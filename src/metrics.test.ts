import test from 'node:test';
import assert from 'node:assert/strict';
import {
  amdahlSummary,
  buildExplanations,
  computeMetrics,
  formatProgramOutput,
  isPrime,
  parseProgramOutput,
  partitionRanges,
  validateBenchmarkInput,
  type ProgramKey,
  type ProgramResult,
} from './metrics.ts';

test('isPrime classifies edge cases and primes accurately', () => {
  assert.equal(isPrime(-5), false);
  assert.equal(isPrime(0), false);
  assert.equal(isPrime(1), false);
  assert.equal(isPrime(2), true);
  assert.equal(isPrime(3), true);
  assert.equal(isPrime(4), false);
  assert.equal(isPrime(97), true);
  assert.equal(isPrime(100), false);
});

test('prime count up to 1000 matches known pi(1000) = 168', () => {
  let count = 0;
  for (let i = 2; i <= 1000; i++) {
    if (isPrime(i)) count++;
  }
  assert.equal(count, 168);
});

test('partitionRanges splits [2..N] into contiguous disjoint chunks covering every integer', () => {
  const ranges = partitionRanges(1000, 4);
  assert.equal(ranges.length, 4);
  assert.equal(ranges[0].start, 2);
  assert.equal(ranges[3].end, 1000);
  for (let i = 1; i < ranges.length; i++) {
    assert.equal(ranges[i].start, ranges[i - 1].end + 1);
  }
});

test('partitionRanges handles N = 1 cleanly without invalid ranges', () => {
  const ranges = partitionRanges(1, 4);
  assert.equal(ranges.length, 4);
  for (const r of ranges) {
    assert.ok(r.start > r.end);
  }
});

test('validateBenchmarkInput enforces valid bounds', () => {
  assert.deepEqual(validateBenchmarkInput(100000, 3), { ok: true, n: 100000, repeats: 3 });
  assert.equal(validateBenchmarkInput(0, 3).ok, false);
  assert.equal(validateBenchmarkInput(-10, 2).ok, false);
  assert.equal(validateBenchmarkInput(1.5, 2).ok, false);
  assert.equal(validateBenchmarkInput(1000, 0).ok, false);
  assert.equal(validateBenchmarkInput(1000, 11).ok, false);
  assert.equal(validateBenchmarkInput(99_999_999, 1).ok, false);
});

test('parseProgramOutput extracts time and prime count', () => {
  const sample = `
Prime numbers from 1 to 10:
2 3 5 7 

Total prime numbers: 4
Number of threads: 2
Execution Time: 0.001234 seconds
`;
  const parsed = parseProgramOutput(sample);
  assert.deepEqual(parsed, { time: 0.001234, count: 4 });
  assert.equal(parseProgramOutput('garbage output'), null);
});

test('formatProgramOutput formats primes and summary matching parseProgramOutput', () => {
  const flags = new Uint8Array(11);
  for (let i = 2; i <= 10; i++) {
    if (isPrime(i)) flags[i] = 1;
  }
  const { count, output } = formatProgramOutput(10, flags, 4, 0.0025);
  assert.equal(count, 4);
  const parsed = parseProgramOutput(output);
  assert.deepEqual(parsed, { time: 0.0025, count: 4 });
});

test('computeMetrics, amdahlSummary, and buildExplanations calculate speedup, efficiency, and Amdahl alpha', () => {
  const raw: Record<ProgramKey, { time: number; count: number }> = {
    c_seq: { time: 0.4, count: 78498 },
    c_t2: { time: 0.22, count: 78498 },
    c_t4: { time: 0.14, count: 78498 },
    j_seq: { time: 0.6, count: 78498 },
    j_t2: { time: 0.34, count: 78498 },
    j_t4: { time: 0.22, count: 78498 },
  };
  const { metrics, amdahlRaw } = computeMetrics(raw);

  assert.ok(Math.abs((metrics.c_t2?.speedup ?? 0) - 0.4 / 0.22) < 1e-6);
  assert.ok(Math.abs((metrics.c_t4?.efficiency ?? 0) - ((0.4 / 0.14) / 4) * 100) < 1e-6);

  const cAmdahl = amdahlSummary(amdahlRaw.C);
  assert.ok(cAmdahl !== null);
  assert.ok(cAmdahl.alpha > 0 && cAmdahl.alpha < 1);
  assert.ok(Math.abs(cAmdahl.max_speedup - 1 / cAmdahl.alpha) < 1e-6);

  const fullResults: Record<ProgramKey, ProgramResult> = {
    c_seq: { key: 'c_seq', label: 'C Sequential', lang: 'C', threads: 1, time: 0.4, times: [0.4], count: 78498 },
    c_t2: { key: 'c_t2', label: 'C 2 Threads', lang: 'C', threads: 2, time: 0.22, times: [0.22], count: 78498 },
    c_t4: { key: 'c_t4', label: 'C 4 Threads', lang: 'C', threads: 4, time: 0.14, times: [0.14], count: 78498 },
    j_seq: { key: 'j_seq', label: 'Java Sequential', lang: 'Java', threads: 1, time: 0.6, times: [0.6], count: 78498 },
    j_t2: { key: 'j_t2', label: 'Java 2 Threads', lang: 'Java', threads: 2, time: 0.34, times: [0.34], count: 78498 },
    j_t4: { key: 'j_t4', label: 'Java 4 Threads', lang: 'Java', threads: 4, time: 0.22, times: [0.22], count: 78498 },
  };
  const jAmdahl = amdahlSummary(amdahlRaw.Java);
  const explanations = buildExplanations(fullResults, metrics, {
    C: cAmdahl ?? undefined,
    Java: jAmdahl ?? undefined,
  });
  assert.ok(explanations.length >= 5);
  assert.equal(explanations[0].title, 'C vs Java (sequential)');
  assert.match(explanations[0].body, /50% faster/);
});

test('SOURCE_FILES covers all 6 benchmark programs in order', async () => {
  const { PROGRAMS } = await import('./metrics.ts');
  const { SOURCE_FILES } = await import('./sources.ts');
  assert.equal(SOURCE_FILES.length, 6);
  assert.deepEqual(
    SOURCE_FILES.map((s) => s.key),
    PROGRAMS.map((p) => p.key),
  );
  for (const s of SOURCE_FILES) {
    assert.ok(s.code.includes('isPrime'), `Expected isPrime in ${s.filename}`);
  }
});
