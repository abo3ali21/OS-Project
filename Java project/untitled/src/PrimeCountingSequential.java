
import java.util.Scanner;

public class PrimeCountingSequential {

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

    public static void main(String[] args) {

        Scanner scanner = new Scanner(System.in);

        System.out.print("Enter the limit (N): ");
        int N = scanner.nextInt();

        if (N < 1) {
            System.out.println("Invalid input!");
            scanner.close();
            return;
        }

        long primeCount = 0;

        // Store prime numbers
        boolean[] primeFlags = new boolean[N + 1];

        // Start measuring execution time
        long startTime = System.nanoTime();

        // Find prime numbers
        for (int i = 2; i <= N; i++) {

            if (isPrime(i)) {
                primeFlags[i] = true;
                primeCount++;
            }
        }

        // Stop measuring execution time
        long endTime = System.nanoTime();

        double executionTime =
                (endTime - startTime) / 1_000_000_000.0;

        // Print prime numbers
        System.out.println("\nPrime numbers from 1 to " + N + ":");

        int printed = 0;

        for (int i = 2; i <= N; i++) {

            if (primeFlags[i]) {
                System.out.print(i + " ");
                printed++;

                if (printed % 10 == 0) {
                    System.out.println();
                }
            }
        }

        System.out.println("\n\nTotal prime numbers: " + primeCount);
        System.out.println("Number of threads: 1");
        System.out.printf("Execution Time: %.6f seconds%n",
                executionTime);

        scanner.close();
    }
}
