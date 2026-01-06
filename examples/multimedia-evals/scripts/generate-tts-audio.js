#!/usr/bin/env node
/**
 * Generate TTS audio files for the multimedia-evals dataset.
 * Uses OpenAI's TTS API to create realistic audio from transcripts.
 *
 * Usage: node scripts/generate-tts-audio.js
 *
 * Requires OPENAI_API_KEY environment variable.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, '..');

// Audio samples to generate
const audioSamples = [
  {
    id: 'order-status',
    transcript: "Hi, I'm calling to check on my order. It was supposed to arrive yesterday but I haven't received it yet.",
    voice: 'alloy'
  },
  {
    id: 'refund-request',
    transcript: "I'd like to request a refund for my recent purchase. The product didn't meet my expectations.",
    voice: 'echo'
  },
  {
    id: 'technical-support',
    transcript: "I'm having trouble logging into my account. It keeps saying my password is incorrect but I know it's right.",
    voice: 'nova'
  }
];

async function generateTTS(text, voice, outputPath) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY environment variable is required');
  }

  console.log(`Generating TTS for: "${text.substring(0, 50)}..." with voice: ${voice}`);

  const response = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'tts-1',
      input: text,
      voice: voice,
      response_format: 'wav',
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`TTS API error: ${response.status} - ${error}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  // Ensure directory exists
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, buffer);

  console.log(`  Saved: ${outputPath} (${buffer.length} bytes)`);
  return buffer.length;
}

async function main() {
  console.log('Generating TTS audio files for multimedia-evals dataset\n');

  const audioDir = join(projectRoot, '.promptops', 'assets', 'audio');

  for (const sample of audioSamples) {
    const outputPath = join(audioDir, `${sample.id}.wav`);
    try {
      await generateTTS(sample.transcript, sample.voice, outputPath);
    } catch (error) {
      console.error(`Failed to generate ${sample.id}: ${error.message}`);
    }
  }

  // Update the dataset to use the new audio files
  console.log('\nUpdating dataset...');

  const datasetPath = join(projectRoot, 'datasets', 'audio-support.jsonl');
  const newDataset = [
    {
      input: { context: "Customer calling about order status", customer_id: "C12345" },
      audio: [{ path: ".promptops/assets/audio/order-status.wav", mimeType: "audio/wav", transcript: audioSamples[0].transcript }],
      expected: { intent: "order_status", sentiment: "concerned" }
    },
    {
      input: { context: "Customer requesting refund", customer_id: "C67890" },
      audio: [{ path: ".promptops/assets/audio/refund-request.wav", mimeType: "audio/wav", transcript: audioSamples[1].transcript }],
      expected: { intent: "refund_request", sentiment: "neutral" }
    },
    {
      input: { context: "Customer with technical issue", customer_id: "C11111" },
      audio: [{ path: ".promptops/assets/audio/technical-support.wav", mimeType: "audio/wav", transcript: audioSamples[2].transcript }],
      expected: { intent: "technical_support", sentiment: "frustrated" }
    }
  ];

  const jsonlContent = newDataset.map(row => JSON.stringify(row)).join('\n') + '\n';
  writeFileSync(datasetPath, jsonlContent);
  console.log(`Updated: ${datasetPath}`);

  console.log('\nDone! Audio files generated and dataset updated.');
}

main().catch(console.error);
