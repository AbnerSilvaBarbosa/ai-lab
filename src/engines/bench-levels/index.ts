import "server-only";
import type { BenchImpl } from "@/core/bench/types";
import { runL4 } from "./l4";
import { runL5 } from "./l5";
import { runL6 } from "./l6";
import { runL7 } from "./l7";
import { runL8 } from "./l8";
import { runL9 } from "./l9";
import type { LevelOutcome } from "./types";

type Runner = (impl: BenchImpl, caseId: string, model: string, signal?: AbortSignal) => Promise<LevelOutcome>;

/** Executores dos níveis 4 a 9: cada um sabe montar o seu caso e pontuar pelo gabarito. */
export const LEVEL_RUNNERS: Record<number, Runner> = { 4: runL4, 5: runL5, 6: runL6, 7: runL7, 8: runL8, 9: runL9 };
