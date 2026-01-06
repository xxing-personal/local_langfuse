/**
 * Script to generate a sample WAV audio file for testing.
 * 
 * Usage: node generate-sample-audio.js
 * 
 * This creates a 3-second WAV file with a simple sine wave tone.
 * For real testing, replace with actual recorded audio.
 */

const fs = require('fs');
const path = require('path');

// WAV file parameters
const sampleRate = 24000; // 24kHz (OpenAI Realtime API requirement)
const duration = 3; // seconds
const frequency = 440; // Hz (A4 note)
const amplitude = 0.3;

// Calculate buffer size
const numSamples = sampleRate * duration;
const dataSize = numSamples * 2; // 16-bit = 2 bytes per sample

// Create WAV header
function createWavHeader(dataSize) {
  const buffer = Buffer.alloc(44);
  
  // RIFF header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4); // File size - 8
  buffer.write('WAVE', 8);
  
  // fmt subchunk
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // Subchunk1Size (16 for PCM)
  buffer.writeUInt16LE(1, 20); // AudioFormat (1 = PCM)
  buffer.writeUInt16LE(1, 22); // NumChannels (1 = mono)
  buffer.writeUInt32LE(sampleRate, 24); // SampleRate
  buffer.writeUInt32LE(sampleRate * 2, 28); // ByteRate
  buffer.writeUInt16LE(2, 32); // BlockAlign
  buffer.writeUInt16LE(16, 34); // BitsPerSample
  
  // data subchunk
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  
  return buffer;
}

// Generate sine wave samples
function generateSineWave() {
  const buffer = Buffer.alloc(dataSize);
  
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const sample = Math.sin(2 * Math.PI * frequency * t) * amplitude;
    const intSample = Math.round(sample * 32767); // Convert to 16-bit
    buffer.writeInt16LE(intSample, i * 2);
  }
  
  return buffer;
}

// Create the WAV file
const header = createWavHeader(dataSize);
const data = generateSineWave();
const wavBuffer = Buffer.concat([header, data]);

const outputPath = path.join(__dirname, 'sample-audio.wav');
fs.writeFileSync(outputPath, wavBuffer);

console.log(`Created ${outputPath}`);
console.log(`Duration: ${duration} seconds`);
console.log(`Sample rate: ${sampleRate} Hz`);
console.log(`File size: ${wavBuffer.length} bytes`);
