import "server-only";
import type { BenchImpl } from "@/core/bench/types";
import { l1 } from "./l1-chat";
import { l2 } from "./l2-extract";
import { l3 } from "./l3-agent";
import { l4, l4Profile } from "./l4-memory";
import { l5 } from "./l5-rag";
import { l6 } from "./l6-workflow";
import { l7 } from "./l7-hitl";
import { l8 } from "./l8-review";
import { l9 } from "./l9-supervisor";
import { l10 } from "./l10-stress";

export const langchainBench: BenchImpl = { l1, l2, l3, l4, l4Profile, l5, l6, l7, l8, l9, l10 };
