import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  amdahlSummary,
  buildExplanations,
  computeMetrics,
  MAX_OUTPUT_CHARS,
  parseProgramOutput,
  PROGRAMS,
  type AmdahlSummary,
  type BenchmarkResponse,
  type Language,
  type ProgramKey,
  type ProgramResult,
  type ProgramSpec,
} from './metrics.ts';

const ROOT_DIR = process.cwd();
const C_BIN_DIR = path.join(ROOT_DIR, 'C project', 'bin');
const JAVA_OUT_DIR = path.join(ROOT_DIR, 'Java project', 'untitled', 'out');

function getCommandForProgram(prog: ProgramSpec): { cmd: string; args: string[] } {
  if (prog.lang === 'C') {
    const exeName =
      prog.threads === 1
        ? 'PrimeCountingSeq.exe'
        : prog.threads === 2
          ? 'PrimeCounting2.exe'
          : 'PrimeCounting4.exe';
    const exePath = path.join(C_BIN_DIR, exeName);
    if (!fs.existsSync(exePath)) {
      throw new Error(`C executable not found: ${exePath}`);
    }
    return { cmd: exePath, args: [] };
  }

  // Java
  const className =
    prog.threads === 1
      ? 'PrimeCountingSequential'
      : prog.threads === 2
        ? 'PrimeCounting2'
        : 'PrimeCounting4';

  if (!fs.existsSync(JAVA_OUT_DIR)) {
    throw new Error(`Java output directory not found: ${JAVA_OUT_DIR}`);
  }
  return { cmd: 'java', args: ['-cp', JAVA_OUT_DIR, className] };
}

function runExternalProcess(
  cmd: string,
  args: string[],
  n: number,
): Promise<{ time: number; count: number; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let tail = '';
    let stderr = '';

    const appendTail = (chunk: string) => {
      tail += chunk;
      if (tail.length > MAX_OUTPUT_CHARS * 2) {
        tail = tail.slice(-MAX_OUTPUT_CHARS);
      }
    };

    child.stdout.setEncoding('utf-8');
    child.stdout.on('data', appendTail);
    child.stderr.setEncoding('utf-8');
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
      appendTail(chunk);
    });

    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Process "${cmd}" exited with code ${code}: ${stderr}`));
        return;
      }
      const trimmed = tail.length > MAX_OUTPUT_CHARS ? tail.slice(-MAX_OUTPUT_CHARS) : tail;
      const parsed = parseProgramOutput(trimmed);
      if (!parsed) {
        reject(new Error(`Could not parse output from "${cmd}". Output:\n${trimmed}`));
        return;
      }
      resolve({ time: parsed.time, count: parsed.count, output: trimmed });
    });

    child.stdin.write(`${n}\n`);
    child.stdin.end();
  });
}

async function runSingleProgram(
  prog: ProgramSpec,
  n: number,
): Promise<{ time: number; count: number; output: string }> {
  const { cmd, args } = getCommandForProgram(prog);
  return runExternalProcess(cmd, args, n);
}

export async function runBenchmark(n: number, repeats: number): Promise<BenchmarkResponse> {
  const results = {} as Record<ProgramKey, ProgramResult>;
  const outputs = {} as Record<ProgramKey, string>;

  for (const prog of PROGRAMS) {
    const times: number[] = [];
    let count = 0;
    let lastOutput = '';

    for (let r = 0; r < repeats; r++) {
      const run = await runSingleProgram(prog, n);
      times.push(run.time);
      count = run.count;
      lastOutput = run.output;
    }

    const avgTime = times.reduce((sum, v) => sum + v, 0) / times.length;
    results[prog.key] = {
      key: prog.key,
      label: prog.label,
      lang: prog.lang,
      threads: prog.threads,
      time: avgTime,
      times,
      count,
    };
    outputs[prog.key] = lastOutput;
  }

  const rawForMetrics = {} as Record<ProgramKey, { time: number; count: number }>;
  for (const prog of PROGRAMS) {
    rawForMetrics[prog.key] = {
      time: results[prog.key].time,
      count: results[prog.key].count,
    };
  }

  const { metrics, amdahlRaw } = computeMetrics(rawForMetrics);
  const amdahl: Partial<Record<Language, AmdahlSummary>> = {};

  for (const lang of ['C', 'Java'] as const) {
    const summary = amdahlSummary(amdahlRaw[lang]);
    if (summary) {
      amdahl[lang] = summary;
    }
  }

  const distinctCounts = new Set(Object.values(results).map((r) => r.count));
  const correctness = {
    match: distinctCounts.size === 1,
    count: results.c_seq.count,
  };

  return {
    n,
    repeats,
    results,
    metrics,
    amdahl,
    correctness,
    outputs,
    explanations: buildExplanations(results, metrics, amdahl),
  };
}