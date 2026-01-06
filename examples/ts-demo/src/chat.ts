/**
 * Demo: Chat assistant prompt with real LLM calls
 *
 * Shows how to:
 * - Use chat prompts (type: chat)
 * - Configure system messages with variables
 * - Have a real conversation with the LLM
 *
 * Prerequisites:
 * - Set OPENAI_API_KEY or ANTHROPIC_API_KEY environment variable
 * - Run `npm run setup` to initialize database and import prompts
 */

import { PromptManager } from '@local-promptops/sdk';
import { createProvider, inferProviderFromModel, type LLMMessage } from '@local-promptops/core';

const DB_PATH = '.promptops/prompts.db';
const LABEL = process.env.PROMPT_LABEL ?? 'production';
const MODEL = process.env.MODEL ?? 'gpt-4o-mini';

interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

async function main() {
  console.log(`\n💬 Chat Assistant Demo (label: ${LABEL}, model: ${MODEL})\n`);
  console.log('='.repeat(50));

  // Create LLM provider
  const providerType = inferProviderFromModel(MODEL) ?? 'openai';
  const provider = createProvider({ provider: providerType });
  console.log(`Using ${providerType} provider`);

  const manager = new PromptManager(DB_PATH);

  try {
    const prompt = manager.getPrompt('assistant', { label: LABEL });
    console.log(`\n📝 Prompt: ${prompt.name} v${prompt.versionInt}`);

    // Configure the assistant
    const config = {
      persona: 'a senior software engineer',
      tone: 'professional but friendly',
      style: 'detailed and thorough',
      format: 'use code examples when relevant',
      capabilities: [
        'Code review and optimization',
        'Architecture design',
        'Debugging assistance',
        'Best practices guidance',
      ],
      constraints: [
        'Never provide insecure code examples',
        'Always explain the reasoning',
      ],
    };

    // Compile the system message
    const systemMessages = manager.compile(prompt, config) as Message[];

    console.log('\n--- System Message (compiled) ---');
    console.log(systemMessages[0].content.substring(0, 200) + '...');

    // Create conversation with user question
    const userQuestion = 'How should I structure error handling in a TypeScript Express API?';
    const conversation: LLMMessage[] = [
      ...systemMessages,
      { role: 'user', content: userQuestion },
    ];

    console.log('\n--- User Question ---');
    console.log(`👤 ${userQuestion}`);

    // Call LLM
    console.log('\n--- Assistant Response ---');
    const start = Date.now();
    const response = await provider.chat({
      model: MODEL,
      messages: conversation,
      temperature: 0.7,
      maxTokens: 500,
    });
    const latencyMs = Date.now() - start;

    console.log(`🤖 ${response.content}`);
    console.log(`\n(${response.usage?.totalTokens ?? 'N/A'} tokens, ${latencyMs}ms)`);

    // Log the run
    manager.logRun({
      promptVersionId: prompt.versionId,
      input: { ...config, user_message: userQuestion },
      output: response.content,
      labelUsed: LABEL,
      latencyMs,
      tokensIn: response.usage?.promptTokens,
      tokensOut: response.usage?.completionTokens,
      metadata: { model: MODEL, type: 'chat' },
    });

    // Continue conversation with follow-up
    console.log('\n--- Follow-up Question ---');
    const followUp = 'Can you show a simple code example?';
    console.log(`👤 ${followUp}`);

    const followUpConversation: LLMMessage[] = [
      ...conversation,
      { role: 'assistant', content: response.content },
      { role: 'user', content: followUp },
    ];

    const start2 = Date.now();
    const response2 = await provider.chat({
      model: MODEL,
      messages: followUpConversation,
      temperature: 0.7,
      maxTokens: 600,
    });
    const latencyMs2 = Date.now() - start2;

    console.log('\n--- Assistant Response ---');
    console.log(`🤖 ${response2.content}`);
    console.log(`\n(${response2.usage?.totalTokens ?? 'N/A'} tokens, ${latencyMs2}ms)`);

    // Log follow-up run
    manager.logRun({
      promptVersionId: prompt.versionId,
      input: { ...config, user_message: followUp, context: 'follow-up' },
      output: response2.content,
      labelUsed: LABEL,
      latencyMs: latencyMs2,
      tokensIn: response2.usage?.promptTokens,
      tokensOut: response2.usage?.completionTokens,
      metadata: { model: MODEL, type: 'chat', turn: 2 },
    });

    console.log('\n' + '='.repeat(50));
    console.log('✅ Chat demo complete! 2 runs logged to database.');
  } finally {
    manager.close();
  }
}

main().catch(console.error);
