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

    const int NUM_THREADS = 4;

    printf("Enter the limit (N): ");

    if (scanf("%d", &N) != 1 || N < 1) {
        printf("Invalid input!\n");
        return 1;
    }

    // Allocate memory
    unsigned char* primeFlags =
        calloc((size_t)N + 1, sizeof(unsigned char));

    if (primeFlags == NULL) {
        printf("Memory allocation failed!\n");
        return 1;
    }

    pthread_t threads[4];
    ThreadData data[4];

    // Divide numbers between 4 threads
    int totalNumbers = N - 1;

    for (int i = 0; i < NUM_THREADS; i++) {
        data[i].start =
            2 + (totalNumbers * i) / NUM_THREADS;

        data[i].end =
            1 + (totalNumbers * (i + 1)) / NUM_THREADS;

        data[i].primeFlags = primeFlags;
    }

    // High-resolution timer
    LARGE_INTEGER start, end, frequency;

    QueryPerformanceFrequency(&frequency);
    QueryPerformanceCounter(&start);

    // Create threads
    int created = 0;

    for (int i = 0; i < NUM_THREADS; i++) {
        if (pthread_create(
                &threads[i],
                NULL,
                countPrimes,
                &data[i]) != 0) {

            printf("Thread creation failed!\n");
            break;
        }

        created++;
    }

    // Wait for created threads
    for (int i = 0; i < created; i++) {
        pthread_join(threads[i], NULL);
    }

    if (created != NUM_THREADS) {
        free(primeFlags);
        return 1;
    }

    QueryPerformanceCounter(&end);

    // Calculate execution time
    double executionTime =
        (double)(end.QuadPart - start.QuadPart)
        / frequency.QuadPart;

    // Print prime numbers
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

    printf("\n\nTotal prime numbers: %lld\n", primeCount);
    printf("Number of threads: 4\n");
    printf("Execution Time: %.6f seconds\n", executionTime);

    free(primeFlags);

    return 0;
}
