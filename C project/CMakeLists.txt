
cmake_minimum_required(VERSION 3.20)

project(OS_Project C)

set(CMAKE_C_STANDARD 11)

find_package(Threads REQUIRED)

# Sequential
add_executable(PrimeCounting
        "Prime Counting – C Sequential.c"
)

# 2 Threads
add_executable(PrimeCounting2
        prime_2_threads.c
)

target_link_libraries(PrimeCounting2 PRIVATE Threads::Threads)

# 4 Threads
add_executable(PrimeCounting4
        prime_4_threads.c
)

target_link_libraries(PrimeCounting4 PRIVATE Threads::Threads)
