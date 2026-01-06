/**
 * Demo: Summarizer prompt
 *
 * Shows how to:
 * - Use text prompts with longer content
 * - Control output format with variables
 * - Pass conditional features
 */

import { PromptManager } from '@local-promptops/sdk';

const DB_PATH = '.promptops/prompts.db';
const LABEL = process.env.PROMPT_LABEL ?? 'production';

const sampleText = `
Artificial Intelligence (AI) has transformed from a theoretical concept into a practical
technology that impacts nearly every industry. Machine learning, a subset of AI, enables
computers to learn from data without explicit programming. Deep learning, using neural
networks with many layers, has achieved remarkable results in image recognition, natural
language processing, and game playing.

The development of large language models (LLMs) like GPT-4 and Claude has opened new
possibilities for human-computer interaction. These models can understand context,
generate human-like text, and perform complex reasoning tasks. However, they also raise
important questions about bias, accuracy, and the nature of intelligence itself.

Companies are racing to integrate AI into their products and services. From chatbots to
recommendation systems, from autonomous vehicles to medical diagnosis, AI is becoming
ubiquitous. This rapid adoption brings both opportunities and challenges, including
concerns about job displacement, privacy, and the need for responsible AI development.

The future of AI likely involves continued advances in capabilities, improved efficiency,
and better alignment with human values. Researchers are working on making AI systems more
interpretable, more robust, and more beneficial to society as a whole.
`;

async function main() {
  console.log(`\n📄 Summarizer Demo (label: ${LABEL})\n`);
  console.log('='.repeat(50));

  const manager = new PromptManager(DB_PATH);

  try {
    const prompt = manager.getPrompt('summarizer', { label: LABEL });
    console.log(`\n📝 Prompt: ${prompt.name} v${prompt.versionInt}`);

    // Test 1: Basic summary
    console.log('\n--- Test 1: Basic Summary ---');
    const basic = manager.compile(prompt, {
      text: sampleText.trim(),
      length: 'short',
    });
    console.log('Input: { text: "...", length: "short" }');
    console.log('\nCompiled prompt:');
    console.log(basic);

    manager.logRun({
      promptVersionId: prompt.versionId,
      input: { text: '[article about AI]', length: 'short' },
      output: basic,
      labelUsed: LABEL,
      latencyMs: 2,
    });

    // Test 2: Focused summary (v2+)
    console.log('\n--- Test 2: Focused Summary ---');
    const focused = manager.compile(prompt, {
      text: sampleText.trim(),
      length: 'medium',
      focus: 'business implications and opportunities',
    });
    console.log('Input: { text: "...", length: "medium", focus: "business implications" }');
    console.log('\nCompiled prompt:');
    console.log(focused);

    manager.logRun({
      promptVersionId: prompt.versionId,
      input: { text: '[article about AI]', length: 'medium', focus: 'business implications' },
      output: focused,
      labelUsed: LABEL,
      latencyMs: 2,
    });

    // Test 3: Full featured (v3)
    console.log('\n--- Test 3: Full Featured Summary ---');
    const full = manager.compile(prompt, {
      text: sampleText.trim(),
      length: 'comprehensive',
      audience: 'business executives',
      focus: 'strategic implications',
      bullet_points: true,
      include_quotes: true,
    });
    console.log('Input: { text: "...", audience: "executives", bullet_points: true, ... }');
    console.log('\nCompiled prompt:');
    console.log(full);

    manager.logRun({
      promptVersionId: prompt.versionId,
      input: {
        text: '[article about AI]',
        length: 'comprehensive',
        audience: 'business executives',
        bullet_points: true,
      },
      output: full,
      labelUsed: LABEL,
      latencyMs: 3,
      metadata: { contentLength: sampleText.length },
    });

    console.log('\n' + '='.repeat(50));
    console.log('✅ Summarizer demo complete!');
    console.log('\nNotice how different prompt versions produce different output formats.');
  } finally {
    manager.close();
  }
}

main().catch(console.error);
