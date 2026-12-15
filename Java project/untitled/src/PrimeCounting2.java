import java.lang.Thread;
import java.util.Scanner;

public class PrimeCounting2 {

    static class PrimeWorker extends Thread {
        private final int start;
        private final int end;
        private final boolean[] primeFlags;

        public PrimeWorker(int start, int end, boolean[] primeFlags) {
            this.start = start;
            this.end = end;
            this.primeFlags = primeFlags;
        }

        private boolean isPrime(int n) {
            if (n < 2) return false;
            for (int i = 2; i <= n / i; i++) {
                if (n % i == 0) return false;
            }
            return true;
        }

        @Override
        public void run() {
            for (int i = start; i <= end; i++) {
                if (isPrime(i)) {
                    primeFlags[i] = true;
                }
            }
        }
    }

    public static void main(String[] args) throws InterruptedException {
        Scanner scanner = new Scanner(System.in);
        System.out.print("Enter the limit (N): ");
        if (!scanner.hasNextInt()) {
            System.out.println("Invalid input!");
            return;
        }
        int N = scanner.nextInt();
        if (N < 1) {
            System.out.println("Invalid input!");
            return;
        }

        final int NUM_THREADS = 2;
        boolean[] primeFlags = new boolean[N + 1];
        PrimeWorker[] threads = new PrimeWorker[NUM_THREADS];

        long totalNumbers = (long) N - 1;
        for (int i = 0; i < NUM_THREADS; i++) {
            int start = (int) (2 + (totalNumbers * i) / NUM_THREADS);
            int end = (int) (1 + (totalNumbers * (i + 1)) / NUM_THREADS);
            threads[i] = new PrimeWorker(start, end, primeFlags);
        }

        long startTime = System.nanoTime();

        for (int i = 0; i < NUM_THREADS; i++) {
            threads[i].start();
        }
        for (int i = 0; i < NUM_THREADS; i++) {
            threads[i].join();
        }

        long endTime = System.nanoTime();
        double executionTime = (endTime - startTime) / 1e9;

        long primeCount = 0;
        System.out.printf("%nPrime numbers from 1 to %d:%n", N);
        for (int i = 2; i <= N; i++) {
            if (primeFlags[i]) {
                System.out.print(i + " ");
                primeCount++;
                if (primeCount % 10 == 0) System.out.println();
            }
        }

        System.out.printf("%n%nTotal prime numbers: %d%n", primeCount);
        System.out.println("Number of threads: " + NUM_THREADS);
        System.out.printf("Execution Time: %.6f seconds%n", executionTime);
    }
}