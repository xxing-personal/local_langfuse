# LLM Provider Integration

Local PromptOps does not execute LLM calls for you (except in the CLI evaluation runner). Use the SDKs to fetch and compile prompts, call your provider, then log runs.

## Recommended Prompt Config Shape

Frontmatter is stored as raw JSON in `prompt.config`. A common pattern is:

```yaml
model:
  provider: openai
  model: gpt-4
  temperature: 0.7
  maxTokens: 1024
```

Adjust the examples below if you use a different schema (for example, `config.temperature`).

---

## OpenAI

### TypeScript

```typescript
import OpenAI from 'openai';
import { PromptManager } from '@local-promptops/sdk';

const openai = new OpenAI();
const manager = new PromptManager('.promptops/prompts.db');

async function chat(userMessage: string) {
  const prompt = manager.getPrompt('assistant');
  const messages = manager.compile(prompt, {
    persona: 'helpful assistant',
  }) as { role: 'system' | 'user' | 'assistant'; content: string }[];

  messages.push({ role: 'user', content: userMessage });

  const modelConfig = (prompt.config.model ?? {}) as {
    model?: string;
    temperature?: number;
    maxTokens?: number;
  };

  const startTime = Date.now();
  const response = await openai.chat.completions.create({
    model: modelConfig.model ?? 'gpt-4',
    messages,
    temperature: modelConfig.temperature ?? 0.7,
    max_tokens: modelConfig.maxTokens ?? 1024,
  });
  const latencyMs = Date.now() - startTime;

  const output = response.choices[0]?.message?.content ?? '';

  manager.logRun({
    promptVersionId: prompt.versionId,
    input: { persona: 'helpful assistant', userMessage },
    output,
    labelUsed: 'production',
    latencyMs,
    tokensIn: response.usage?.prompt_tokens,
    tokensOut: response.usage?.completion_tokens,
    metadata: {
      model: response.model,
      finishReason: response.choices[0]?.finish_reason,
    },
  });

  return output;
}
```

### Python

```python
import time
from openai import OpenAI
from local_promptops import PromptManager, RunParams

client = OpenAI()

with PromptManager(".promptops/prompts.db") as manager:
    prompt = manager.get_prompt("assistant")
    messages = manager.compile(prompt, {"persona": "helpful assistant"})
    messages.append({"role": "user", "content": "Hello"})

    model_cfg = prompt.config.get("model", {})

    start = time.time()
    response = client.chat.completions.create(
        model=model_cfg.get("model", "gpt-4"),
        messages=messages,
        temperature=model_cfg.get("temperature", 0.7),
        max_tokens=model_cfg.get("maxTokens", 1024),
    )
    latency_ms = int((time.time() - start) * 1000)

    manager.log_run(RunParams(
        prompt_version_id=prompt.version_id,
        input={"persona": "helpful assistant", "user_message": "Hello"},
        output=response.choices[0].message.content,
        latency_ms=latency_ms,
        tokens_in=response.usage.prompt_tokens,
        tokens_out=response.usage.completion_tokens,
    ))
```

---

## Anthropic

### TypeScript

```typescript
import Anthropic from '@anthropic-ai/sdk';
import { PromptManager } from '@local-promptops/sdk';

const anthropic = new Anthropic();
const manager = new PromptManager('.promptops/prompts.db');

async function ask(question: string) {
  const prompt = manager.getPrompt('assistant');
  const messages = manager.compile(prompt, { task: question }) as {
    role: 'system' | 'user' | 'assistant';
    content: string;
  }[];

  const systemMessage = messages.find(m => m.role === 'system');
  const userMessages = messages.filter(m => m.role !== 'system');

  const modelConfig = (prompt.config.model ?? {}) as {
    model?: string;
    temperature?: number;
    maxTokens?: number;
  };

  const startTime = Date.now();
  const response = await anthropic.messages.create({
    model: modelConfig.model ?? 'claude-3-opus-20240229',
    system: systemMessage?.content,
    messages: userMessages,
    temperature: modelConfig.temperature ?? 0.7,
    max_tokens: modelConfig.maxTokens ?? 1024,
  });
  const latencyMs = Date.now() - startTime;

  const output = response.content[0]?.text ?? '';

  manager.logRun({
    promptVersionId: prompt.versionId,
    input: { task: question },
    output,
    latencyMs,
    tokensIn: response.usage?.input_tokens,
    tokensOut: response.usage?.output_tokens,
    metadata: {
      model: response.model,
      stopReason: response.stop_reason,
    },
  });

  return output;
}
```

---

## Google (Gemini)

### TypeScript (Core Provider)

```typescript
import { createProvider } from '@local-promptops/core';

const provider = createProvider({ provider: 'google' });
const response = await provider.chat({
  model: 'gemini-2.0-flash',
  messages: [{ role: 'user', content: 'Hello' }],
});
```

Set `GOOGLE_API_KEY` in the environment when using the core provider.

---

## Built-In Provider (Core)

The core package includes minimal providers that use `fetch` (OpenAI, Anthropic, Google, Mock). The CLI evaluation runner uses these internally. You can also use them directly in Node:

```typescript
import { createProvider } from '@local-promptops/core';

const provider = createProvider({ provider: 'openai' });
const response = await provider.chat({
  model: 'gpt-4',
  messages: [{ role: 'user', content: 'Hello' }],
});
```

Set `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `GOOGLE_API_KEY` in the environment when using `createProvider` without explicit API keys.
