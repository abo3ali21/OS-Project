import { parentPort } from 'node:worker_threads';

function isPrime(n) {
  if (n < 2) return false;
  for (let i = 2; i * i <= n; i++) {
    if (n % i === 0) return false;
  }
  return true;
}

parentPort?.on('message', ({ id, start, end, buffer }) => {
  const flags = new Uint8Array(buffer);
  for (let i = start; i <= end; i++) {
    if (isPrime(i)) {
      flags[i] = 1;
    }
  }
  parentPort?.postMessage({ id });
});

parentPort?.postMessage({ ready: true });
