/**
 * Demo: Compare prompt versions
 *
 * Shows how to:
 * - Fetch different versions of the same prompt
 * - Compare outputs side by side
 * - Understand version evolution
 */

import { PromptManager } from '@local-promptops/sdk';

const DB_PATH = '.promptops/prompts.db';

async function main() {
  console.log('\n🔍 Compare Prompt Versions\n');
  console.log('='.repeat(60));

  const manager = new PromptManager(DB_PATH);

  try {
    // Test data
    const testData = {
      name: 'Alice',
      company: 'TechCorp',
      role: 'Product Manager',
      interests: ['AI Strategy', 'User Research', 'Data Analytics'],
    };

    console.log('\n📊 Test Data:');
    console.log(JSON.stringify(testData, null, 2));

    // Compare all three versions of greeting
    console.log('\n' + '─'.repeat(60));
    console.log('GREETING PROMPT - Version Comparison');
    console.log('─'.repeat(60));

    for (let version = 1; version <= 3; version++) {
      try {
        const prompt = manager.getPrompt('greeting', { version });
        const compiled = manager.compile(prompt, testData);

        console.log(`\n📌 Version ${version}:`);
        console.log(`   Description: ${prompt.config.description || 'N/A'}`);
        console.log(`   Temperature: ${prompt.config.temperature || 'default'}`);
        console.log('\n   Output:');
        console.log('   ' + '-'.repeat(40));
        const lines = (compiled as string).split('\n');
        lines.forEach((line) => console.log(`   ${line}`));
        console.log('   ' + '-'.repeat(40));
      } catch (e) {
        console.log(`\n📌 Version ${version}: Not found`);
      }
    }

    // Compare assistant versions
    console.log('\n' + '─'.repeat(60));
    console.log('ASSISTANT PROMPT - Version Comparison');
    console.log('─'.repeat(60));

    const assistantConfig = {
      persona: 'a technical advisor',
      tone: 'professional',
      style: 'concise',
      format: 'bullet points',
      capabilities: ['Code review', 'Architecture advice', 'Performance tuning'],
      constraints: ['Keep responses under 200 words'],
    };

    for (let version = 1; version <= 3; version++) {
      try {
        const prompt = manager.getPrompt('assistant', { version });
        const compiled = manager.compile(prompt, assistantConfig) as Array<{
          role: string;
          content: string;
        }>;

        console.log(`\n📌 Version ${version}:`);
        console.log(`   Type: ${prompt.type}`);
        console.log('\n   System Message:');
        console.log('   ' + '-'.repeat(40));
        const content = compiled[0]?.content || 'N/A';
        const lines = content.split('\n');
        lines.forEach((line) => console.log(`   ${line}`));
        console.log('   ' + '-'.repeat(40));
      } catch (e) {
        console.log(`\n📌 Version ${version}: Not found`);
      }
    }

    console.log('\n' + '='.repeat(60));
    console.log('✅ Comparison complete!');
    console.log('\nKey observations:');
    console.log('  • v1: Simple, basic functionality');
    console.log('  • v2: Added conditional logic and customization');
    console.log('  • v3: Full-featured with loops and advanced formatting');
  } finally {
    manager.close();
  }
}

main().catch(console.error);
