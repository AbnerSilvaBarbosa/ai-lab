<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## ui-sdk

Before using ui-sdk, read node_modules/@ui-sdk/react/docs/llms.txt. To build a new component, also search node_modules/@ui-sdk/react/docs/core.md by heading, and read rendering.md next to it. Agent bridge docs: node_modules/@ui-sdk/react/docs/agents.md.

## AI Lab conventions

- `src/core` must not import any AI framework (ai, langchain, ...). Framework code lives in `src/engines/<id>`.
- Every engine returns the AI SDK UI Message Stream protocol so both fronts (/assistant-ui, /ui-sdk) keep working.
- Before committing anything new (route, screen, engine, tool, command, env var or visible change), use the `readme-showcase` skill (`.claude/skills/readme-showcase/SKILL.md`): update README.md and record/re-record the clip in `docs/clips` when the change is visible.
