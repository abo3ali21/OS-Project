#include <stdio.h>
#include <windows.h>

int isPrime(int n) {
    if (n < 2) {
        return 0;
    }

    for (int i = 2; i <= n / i; i++) {
        if (n % i == 0) {
            return 0;
        }
    }

    return 1;
}

int main() {
    int N;
    long long primeCount = 0;

    printf("Enter the limit (N): ");
    scanf("%d", &N);

    // High-resolution timer (same as threaded versions)
    LARGE_INTEGER start, end, frequency;

    QueryPerformanceFrequency(&frequency);
    QueryPerformanceCounter(&start);

    for (int i = 2; i <= N; i++) {
        if (isPrime(i)) {
            primeCount++;
        }
    }

    QueryPerformanceCounter(&end);

    double executionTime =
        (double)(end.QuadPart - start.QuadPart)
        / frequency.QuadPart;

    printf("\nPrime numbers from 1 to %d:\n", N);

    long long printed = 0;

    for (int i = 2; i <= N; i++) {
        if (isPrime(i)) {
            printf("%d ", i);
            printed++;

            if (printed % 10 == 0) {
                printf("\n");
            }
        }
    }

    printf("\n\nTotal prime numbers: %lld\n", primeCount);
    printf("Number of threads: 1\n");
    printf("Execution Time: %.6f seconds\n", executionTime);

    return 0;
}