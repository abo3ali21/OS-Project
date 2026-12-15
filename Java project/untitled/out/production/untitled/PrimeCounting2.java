
import java.util.Scanner;

public class PrimeCounting2 {

    // Check if a number is prime
    public static boolean isPrime(int n) {

        if (n < 2) {
            return false;
        }

        for (int i = 2; i <= n / i; i++) {
            if (n % i == 0) {
                return false;
            }
        }

        return true;
    }

    // Data passed to each thread
    static class ThreadData implements Runnable {

        private final int start;
        private final int end;
        private final boolean[] primeFlags;

        public ThreadData(int start, int end, boolean[] primeFlags) {
            this.start = start;
            this.end = end;
            this.primeFlags = primeFlags;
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

    public static void main(String[] args) {

        Scanner scanner = new Scanner(System.in);

        System.out.print("Enter the limit (N): ");
        int N = scanner.nextInt();

        if (N < 1) {
            System.out.println("Invalid input!");
            scanner.close();
            return;
        }

        final int NUM_THREADS = 2;

        boolean[] primeFlags = new boolean[N + 1];

        Thread[] threads = new Thread[NUM_THREADS];

        // Divide the range between 2 threads
        int totalNumbers = N - 1;

        long startTime = System.nanoTime();

        for (int i = 0; i < NUM_THREADS; i++) {

            int start = 2 + (totalNumbers * i) / NUM_THREADS;

            int end = 1 + (totalNumbers * (i + 1)) / NUM_THREADS;

            threads[i] = new Thread(
                    new ThreadData(start, end, primeFlags)
            );

            threads[i].start();
        }

        // Wait for all threads to finish
        try {

            for (int i = 0; i < NUM_THREADS; i++) {
                threads[i].join();
            }

        } catch (InterruptedException e) {

            Thread.currentThread().interrupt();
            System.out.println("Thread execution interrupted!");
            scanner.close();
            return;
        }

        long endTime = System.nanoTime();

        double executionTime =
                (endTime - startTime) / 1_000_000_000.0;

        // Print prime numbers in ascending order
        System.out.println("\nPrime numbers from 1 to " + N + ":");

        long primeCount = 0;

        for (int i = 2; i <= N; i++) {

            if (primeFlags[i]) {

                System.out.print(i + " ");
                primeCount++;

                if (primeCount % 10 == 0) {
                    System.out.println();
                }
            }
        }

        System.out.println("\n\nTotal prime numbers: " + primeCount);
        System.out.println("Number of threads: 2");
        System.out.printf("Execution Time: %.6f seconds%n",
                executionTime);

        scanner.close();
    }
}
