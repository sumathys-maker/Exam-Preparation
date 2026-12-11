/**
 * Pre-loaded demo dataset representing a 3-month (90-day) semester exam plan
 * with university profile, 4 subjects, full topic syllabi, and 2 sample question papers.
 */

export function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(baseISO, offsetDays) {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + offsetDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export const SUBJECT_COLORS = [
  '#4f46e5', // Indigo
  '#0d9488', // Teal
  '#d97706', // Amber
  '#e11d48', // Rose
  '#2563eb', // Blue
  '#7c3aed', // Violet
  '#059669', // Emerald
  '#ea580c', // Orange
];

export function createDemoState() {
  const startDate = getTodayISO();
  const examDate = addDaysISO(startDate, 90);

  return {
    profile: {
      institutionName: 'Anna University',
      courseRegulation: 'B.E. CSE — Regulation 2021 (Semester IV)',
      examPattern: 'Part A (10 x 2M = 20M) + Part B (5 x 13M = 65M) + Part C (1 x 15M = 15M)',
      startDate,
      examDate,
      weekdayHours: 4.0,
      weekendHours: 6.0,
      preferredBlockMins: 45,
      catchupSundayEvening: true,
    },
    subjects: [
      {
        id: 'subj-dsa',
        name: 'Data Structures & Algorithms',
        code: 'CS3401',
        difficulty: 'Hard',
        preparedness: 'Partial',
        examWeightage: 100,
        color: SUBJECT_COLORS[0],
        rawSyllabus: `Unit 1: Asymptotic Analysis, Recurrence Relations, Master Theorem, Amortized Analysis
Unit 2: AVL Trees, Red-Black Trees, B-Trees, Binomial Heaps
Unit 3: Divide and Conquer, Quicksort, Merge Sort, Dynamic Programming, Knapsack, Matrix Chain Multiplication
Unit 4: Greedy Algorithms, Huffman Coding, Dijkstra Shortest Path, Minimum Spanning Tree (Kruskal & Prim)
Unit 5: Backtracking, N-Queens, Branch and Bound, NP-Completeness & Approximation`,
        paper1Text: `1. Solve T(n) = 2T(n/2) + n log n using Master Theorem or recursion tree. (2M)
2. Explain AVL tree rotations with insertion example for 10, 20, 30, 15, 25. (13M)
3. Solve 0/1 Knapsack problem using Dynamic Programming and write time complexity. (13M)
4. Apply Dijkstra's algorithm to find shortest path from source vertex A. (13M)
5. Explain N-Queens problem using backtracking with state space tree for N=4. (15M)`,
        paper2Text: `1. Define Big-O, Omega, and Theta notations with examples. (2M)
2. Construct an AVL tree and perform deletion with rotations. (13M)
3. Find optimal parenthesization for Matrix Chain Multiplication and compare with 0/1 Knapsack DP. (13M)
4. Trace Kruskal's and Prim's algorithm for Minimum Spanning Tree and compare with Dijkstra shortest path. (13M)
5. Prove that SAT/3-SAT or Vertex Cover is NP-Complete; explain Branch and Bound. (15M)`,
      },
      {
        id: 'subj-os',
        name: 'Operating Systems',
        code: 'CS3451',
        difficulty: 'Medium',
        preparedness: 'Not Started',
        examWeightage: 100,
        color: SUBJECT_COLORS[1],
        rawSyllabus: `Unit 1: OS Structure, System Calls, Process States, PCB, Context Switching
Unit 2: CPU Scheduling (FCFS, SJF, Round Robin, Priority), Thread Models, Synchronization, Semaphores, Producer-Consumer
Unit 3: Deadlocks, Coffman Conditions, Banker's Algorithm, Resource Allocation Graph
Unit 4: Memory Management, Paging, Segmentation, Virtual Memory, Page Replacement (FIFO, LRU, Optimal), Thrashing
Unit 5: File Systems, Disk Scheduling (SCAN, C-SCAN, SSTF), I/O Management & Security`,
        paper1Text: `1. What is thrashing and how does working-set model prevent it? (2M)
2. Calculate average waiting time and turnaround time for SJF and Round Robin scheduling. (13M)
3. Explain Banker's algorithm for deadlock avoidance with a numerical safety sequence example. (13M)
4. Compare FIFO, LRU, and Optimal page replacement algorithms for the given reference string. (13M)
5. Explain SCAN and C-SCAN disk scheduling algorithms with seek-time calculation. (13M)`,
        paper2Text: `1. Differentiate between process and thread; what is a PCB? (2M)
2. Solve Producer-Consumer synchronization problem using Semaphores. (13M)
3. State Coffman conditions for deadlock and trace Banker's algorithm safety check. (13M)
4. Explain Demand Paging and Page Fault handling; compare LRU and FIFO page replacement. (13M)
5. Describe indexed and linked file allocation methods with advantages. (13M)`,
      },
      {
        id: 'subj-dbms',
        name: 'Database Management Systems',
        code: 'CS3492',
        difficulty: 'Medium',
        preparedness: 'Partial',
        examWeightage: 100,
        color: SUBJECT_COLORS[2],
        rawSyllabus: `Unit 1: ER Model, Enhanced ER, Relational Algebra, SQL Queries & Joins
Unit 2: Functional Dependencies, Normalization (1NF, 2NF, 3NF, BCNF), Lossless Join Decomposition
Unit 3: Transaction Processing, ACID Properties, Conflict Serializability, Two-Phase Locking (2PL)
Unit 4: Concurrency Control, Timestamp Ordering, Deadlock Handling, ARIES Recovery Protocol
Unit 5: B+ Tree Indexing, Hashing, Query Optimization & Cost Estimation`,
        paper1Text: `1. State ACID properties of a transaction. (2M)
2. Explain 1NF, 2NF, 3NF, and BCNF normalization with an example relation. (13M)
3. Test conflict serializability using precedence graph and explain Two-Phase Locking. (13M)
4. Construct a B+ Tree of order 4 for inserting keys 10, 20, 5, 15, 30, 25. (13M)
5. Explain ARIES crash recovery phases: Analysis, Redo, Undo. (13M)`,
        paper2Text: `1. What is lossless-join decomposition? (2M)
2. Normalize the given unnormalized table up to BCNF with functional dependencies. (13M)
3. Explain Two-Phase Locking (Strict 2PL) and precedence graph for serializability. (13M)
4. Write Relational Algebra and SQL nested queries for Employee-Department schema. (13M)
5. Compare Static Hashing, Extendible Hashing, and B+ Tree indexing. (13M)`,
      },
      {
        id: 'subj-cn',
        name: 'Computer Networks',
        code: 'CS3591',
        difficulty: 'Easy',
        preparedness: 'Revision Needed',
        examWeightage: 100,
        color: SUBJECT_COLORS[3],
        rawSyllabus: `Unit 1: OSI & TCP/IP Reference Models, Framing, Error Detection (CRC), Sliding Window Protocols
Unit 2: MAC Sublayer, CSMA/CD, Ethernet, VLANs, Spanning Tree Protocol
Unit 3: IPv4 Addressing, Subnetting, CIDR, Routing Algorithms (Distance Vector, Link State, OSPF, BGP)
Unit 4: Transport Layer, TCP Three-Way Handshake, TCP Congestion Control (AIMD, Slow Start), UDP
Unit 5: Application Layer Protocols: HTTP, DNS, SMTP, FTP, Socket Programming`,
        paper1Text: `1. Differentiate between TCP and UDP headers. (2M)
2. Compare OSI and TCP/IP reference models layer by layer. (13M)
3. Perform IPv4 subnetting and explain CIDR aggregation with numerical example. (13M)
4. Explain Distance Vector and Link State routing (OSPF) with Count-to-Infinity problem. (13M)
5. Explain TCP Congestion Control: Slow Start, Congestion Avoidance, Fast Retransmit. (13M)`,
        paper2Text: `1. What is the purpose of DNS and ARP? (2M)
2. Explain Go-Back-N and Selective Repeat Sliding Window protocols. (13M)
3. Trace Link State routing algorithm and compare with Distance Vector routing. (13M)
4. Explain TCP 3-way handshake connection establishment and congestion control phases. (13M)
5. Explain CRC error detection with generator polynomial example. (13M)`,
      },
    ],
    // Populated dynamically by analyzer + scheduler, plus progress tracking
    topics: [],
    questions: [],
    schedule: [],
    completedBlockIds: [],
    masteredQuestionIds: [],
  };
}
