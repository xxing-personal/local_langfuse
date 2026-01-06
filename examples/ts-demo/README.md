# TypeScript Demo

Demo project showing local-promptops TypeScript SDK usage with multiple prompt versions.

## Setup

```bash
# From the monorepo root
cd examples/ts-demo

# Install dependencies
pnpm install

# Initialize database and import prompts
npm run setup
```

## Demo Scripts

### Basic Demo

```bash
# Run with production prompts (v2)
npm run demo

# Run with staging prompts (v3)
npm run demo:staging

# Run with latest prompts
npm run demo:latest
```

### Chat Assistant Demo

```bash
npm run chat
```

Shows how to:
- Use chat prompts (type: chat)
- Configure system messages with variables
- Handle message arrays

### Summarizer Demo

```bash
npm run summarize
```

Shows how to:
- Use text prompts with longer content
- Control output format with variables
- Pass conditional features

### Compare Versions

```bash
npm run compare
```

Shows side-by-side comparison of all three prompt versions.

### View Statistics

```bash
npm run stats
```

Shows:
- Database overview
- Runs by prompt and label
- Recent run history
- Current label configuration

### Run Evals (from repo root)

```bash
# Uses eval specs imported by setup
promptops eval run examples/evals/greeting-quality.eval.yaml --sync
promptops eval run examples/evals/summarizer-eval.eval.yaml --sync
```

## Prompt Versions

### greeting

| Version | Features |
|---------|----------|
| v1 | Basic greeting with name |
| v2 | + company, + role conditionals |
| v3 | + interests loop, + emoji, + unless |

### assistant

| Version | Features |
|---------|----------|
| v1 | Static system message |
| v2 | + persona, tone, format variables |
| v3 | + capabilities loop, + constraints, + markdown |

### summarizer

| Version | Features |
|---------|----------|
| v1 | Basic summarization |
| v2 | + length control, + focus area |
| v3 | + audience, + bullet points, + quotes |

## Label Configuration

After setup:

| Label | Version | Purpose |
|-------|---------|---------|
| production | v2 | Stable, tested |
| staging | v3 | Testing new features |
| latest | v3 | Most recent |

## Project Structure

```
ts-demo/
├── .promptops/
│   └── prompts.db          # SQLite database
├── scripts/
│   └── setup.js            # Database initialization
├── src/
│   ├── demo.ts             # Basic greeting demo
│   ├── chat.ts             # Chat assistant demo
│   ├── summarize.ts        # Summarizer demo
│   ├── compare-versions.ts # Version comparison
│   └── view-stats.ts       # Statistics viewer
├── package.json
└── README.md
```

## Workflow Example

```bash
# 1. Start with production
npm run demo
# Uses v2, logs run to database

# 2. Test new version in staging
npm run demo:staging
# Uses v3, logs run with staging label

# 3. Compare outputs
npm run compare
# See all versions side by side

# 4. View metrics
npm run stats
# See run counts, latency, etc.

# 5. Promote staging to production (CLI)
# Note: CLI is not yet published to npm, use local path:
node ../../packages/cli/dist/index.js label set greeting production 3 --force
```
