
#include <stdio.h>
#include <stdlib.h>
#include <pthread.h>
#include <windows.h>

// Check if a number is prime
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

// Data passed to each thread
typedef struct {
    int start;
    int end;
    unsigned char *primeFlags;
} ThreadData;

// Function executed by each thread
void* countPrimes(void* arg) {
    ThreadData* data = (ThreadData*)arg;

    for (int i = data->start; i <= data->end; i++) {
        if (isPrime(i)) {
            data->primeFlags[i] = 1;
        }
    }

    return NULL;
}

int main() {
    int N;
    long long primeCount = 0;

    printf("Enter the limit (N): ");

    if (scanf("%d", &N) != 1 || N < 1) {
        printf("Invalid input!\n");
        return 1;
    }

    // Allocate memory for prime flags
    unsigned char* primeFlags =
        calloc((size_t)N + 1, sizeof(unsigned char));

    if (primeFlags == NULL) {
        printf("Memory allocation failed!\n");
        return 1;
    }

    // Divide the range into two parts
    int totalNumbers = N - 1;
    int firstCount = totalNumbers / 2;
    int firstEnd = 1 + firstCount;

    ThreadData data[2] = {
        {2, firstEnd, primeFlags},
        {firstEnd + 1, N, primeFlags}
    };

    pthread_t threads[2];

    // High-resolution timer
    LARGE_INTEGER start, end, frequency;

    QueryPerformanceFrequency(&frequency);
    QueryPerformanceCounter(&start);

    // Create first thread
    int result1 = pthread_create(
        &threads[0],
        NULL,
        countPrimes,
        &data[0]
    );

    // Create second thread
    int result2 = pthread_create(
        &threads[1],
        NULL,
        countPrimes,
        &data[1]
    );

    // Check thread creation
    if (result1 != 0 || result2 != 0) {
        printf("Thread creation failed!\n");

        if (result1 == 0) {
            pthread_join(threads[0], NULL);
        }

        if (result2 == 0) {
            pthread_join(threads[1], NULL);
        }

        free(primeFlags);
        return 1;
    }

    // Wait for both threads to finish
    pthread_join(threads[0], NULL);
    pthread_join(threads[1], NULL);

    QueryPerformanceCounter(&end);

    // Calculate execution time
    double executionTime =
        (double)(end.QuadPart - start.QuadPart)
        / frequency.QuadPart;

    // Print prime numbers in ascending order
    printf("\nPrime numbers from 1 to %d:\n", N);

    for (int i = 2; i <= N; i++) {
        if (primeFlags[i]) {
            printf("%d ", i);
            primeCount++;

            if (primeCount % 10 == 0) {
                printf("\n");
            }
        }
    }

    // Print final results
    printf("\n\nTotal prime numbers: %lld\n", primeCount);
    printf("Number of threads: 2\n");
    printf("Execution Time: %.6f seconds\n", executionTime);

    // Free allocated memory
    free(primeFlags);

    return 0;
}
