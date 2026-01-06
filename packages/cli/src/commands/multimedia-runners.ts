/**
 * Multimedia evaluation runners for realtime audio and image generation.
 */

import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { createHash } from 'crypto';
import WebSocket from 'ws';
import pkg from 'wavefile';
const { WaveFile } = pkg;
import type {
  RealtimeRunnerConfig,
  ImageRunnerConfig,
  ArtifactRef,
  DatasetRow,
  MediaRef,
} from '@local-promptops/core';

// For Node.js environments, we can use FormData from undici or native fetch
// Node 18+ has built-in FormData support

/**
 * Artifact directory structure:
 * .promptops/artifacts/evals/<runId>/rows/<rowIndex>/
 *   ├── output_audio_0.wav
 *   ├── output_audio_1.wav
 *   └── output_image_0.png
 */

export interface ArtifactManager {
  /** Base directory for artifacts (typically .promptops/artifacts) */
  baseDir: string;
  /** Run ID for organizing artifacts */
  runId: string;
  /** Create artifact directory for a row */
  getRowDir(rowIndex: number): string;
  /** Save audio artifact and return relative path */
  saveAudio(rowIndex: number, audioIndex: number, data: Buffer, format: string): ArtifactRef;
  /** Save image artifact and return relative path */
  saveImage(rowIndex: number, imageIndex: number, data: Buffer, format: string): ArtifactRef;
}

/**
 * Creates an artifact manager for a specific eval run.
 */
export function createArtifactManager(baseDir: string, runId: string): ArtifactManager {
  const evalsDir = join(baseDir, 'evals', runId);

  return {
    baseDir,
    runId,

    getRowDir(rowIndex: number): string {
      const rowDir = join(evalsDir, 'rows', String(rowIndex));
      if (!existsSync(rowDir)) {
        mkdirSync(rowDir, { recursive: true });
      }
      return rowDir;
    },

    saveAudio(rowIndex: number, audioIndex: number, data: Buffer, format: string): ArtifactRef {
      const rowDir = this.getRowDir(rowIndex);
      const ext = format === 'wav' ? 'wav' : 'raw';
      const filename = `output_audio_${audioIndex}.${ext}`;
      const fullPath = join(rowDir, filename);
      writeFileSync(fullPath, data);

      // Return relative path from project root
      const relativePath = join('.promptops', 'artifacts', 'evals', runId, 'rows', String(rowIndex), filename);

      return {
        path: relativePath,
        mimeType: format === 'wav' ? 'audio/wav' : 'audio/pcm',
        sizeBytes: data.length,
      };
    },

    saveImage(rowIndex: number, imageIndex: number, data: Buffer, format: string): ArtifactRef {
      const rowDir = this.getRowDir(rowIndex);
      const ext = format.toLowerCase();
      const filename = `output_image_${imageIndex}.${ext}`;
      const fullPath = join(rowDir, filename);
      writeFileSync(fullPath, data);

      // Return relative path from project root
      const relativePath = join('.promptops', 'artifacts', 'evals', runId, 'rows', String(rowIndex), filename);

      const mimeTypes: Record<string, string> = {
        png: 'image/png',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        webp: 'image/webp',
      };

      return {
        path: relativePath,
        mimeType: mimeTypes[ext] || 'image/png',
        sizeBytes: data.length,
      };
    },
  };
}

/**
 * Result from realtime audio processing.
 */
export interface RealtimeResult {
  /** Text transcript of the response */
  transcript: string;
  /** Output audio artifacts */
  audioArtifacts: ArtifactRef[];
  /** Processing latency in ms */
  latencyMs: number;
}

/**
 * Reads audio file and returns base64-encoded PCM16 data.
 */
export function readAudioAsBase64(filePath: string, projectRoot: string): string {
  const fullPath = filePath.startsWith('/') ? filePath : join(projectRoot, filePath);
  
  if (!existsSync(fullPath)) {
    throw new Error(`Audio file not found: ${fullPath}`);
  }

  const fileData = readFileSync(fullPath);
  
  // Check if it's a WAV file
  if (fullPath.endsWith('.wav')) {
    const wav = new WaveFile(fileData);
    // Convert to 24kHz mono PCM16 if needed (OpenAI Realtime API requirement)
    wav.toSampleRate(24000);
    wav.toBitDepth('16');
    // Get raw PCM data - getSamples returns the samples array
    const samples = wav.getSamples(true, Int16Array);
    // Handle both single channel (Int16Array) and multi-channel (Int16Array[]) cases
    const sampleArray = Array.isArray(samples) ? samples[0] : samples;
    const buffer = Buffer.from((sampleArray as Int16Array).buffer);
    return buffer.toString('base64');
  }

  // Assume raw PCM16 data
  return fileData.toString('base64');
}

/**
 * Converts PCM16 data to WAV format.
 */
export function pcm16ToWav(pcm16Data: Buffer, sampleRate: number = 24000): Buffer {
  const wav = new WaveFile();
  // Create WAV from PCM16 samples
  const samples = new Int16Array(pcm16Data.buffer, pcm16Data.byteOffset, pcm16Data.length / 2);
  wav.fromScratch(1, sampleRate, '16', samples);
  return Buffer.from(wav.toBuffer());
}

/**
 * Executes a realtime audio evaluation using OpenAI's Realtime API.
 */
export async function executeRealtimeEval(
  row: DatasetRow,
  rowIndex: number,
  compiledPrompt: string,
  config: RealtimeRunnerConfig,
  artifactManager: ArtifactManager,
  apiKey: string,
  projectRoot: string
): Promise<RealtimeResult> {
  const startTime = Date.now();
  const model = config.model || 'gpt-4o-realtime-preview-2024-12-17';
  const voice = config.voice || 'alloy';

  if (process.env.DEBUG_REALTIME_AUDIO === '1') {
    console.log(`[realtime-debug] row=${rowIndex} audioCount=${row.audio?.length ?? 0} projectRoot=${projectRoot}`);
    if (row.audio?.length) {
      for (const ref of row.audio) {
        const resolvedPath = ref.path.startsWith('/') ? ref.path : join(projectRoot, ref.path);
        console.log(`[realtime-debug] audio ref path=${ref.path} resolved=${resolvedPath}`);
      }
    }
  }

  return new Promise((resolve, reject) => {
    const url = `wss://api.openai.com/v1/realtime?model=${model}`;
    const ws = new WebSocket(url, {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'OpenAI-Beta': 'realtime=v1',
      },
    });

    let sessionCreated = false;
    let responseText = '';
    const audioChunks: Buffer[] = [];
    let responseComplete = false;

    const timeout = setTimeout(() => {
      ws.close();
      reject(new Error('Realtime API timeout after 60 seconds'));
    }, 60000);

    ws.on('open', () => {
      // Configure session
      ws.send(JSON.stringify({
        type: 'session.update',
        session: {
          model,
          modalities: ['text', 'audio'],
          instructions: compiledPrompt,
          voice,
          input_audio_format: config.inputFormat || 'pcm16',
          output_audio_format: config.outputFormat || 'pcm16',
          input_audio_transcription: { model: 'whisper-1' },
          turn_detection: null,  // Disable VAD for manual buffer control with pre-recorded audio
        },
      }));
    });

    ws.on('message', async (data) => {
      try {
        const event = JSON.parse(data.toString());

        switch (event.type) {
          case 'session.created':
            // Session created, wait for session.updated after our config is applied
            break;
          case 'session.updated':
            if (sessionCreated) break;  // Only process first session.updated
            sessionCreated = true;
            // Check if we have audio input
            if (row.audio && row.audio.length > 0) {
              // Send audio input
              for (const audioRef of row.audio) {
                const audioBase64 = readAudioAsBase64(audioRef.path, projectRoot);
                const resolvedPath = audioRef.path.startsWith('/') ? audioRef.path : join(projectRoot, audioRef.path);
                const decoded = Buffer.from(audioBase64, 'base64');
                const durationMs = decoded.length > 0 ? (decoded.length / 2 / 24000 * 1000) : 0;
                if (process.env.DEBUG_REALTIME_AUDIO === '1') {
                  console.log(`[realtime-audio] path=${resolvedPath} bytes=${decoded.length} duration_ms=${durationMs.toFixed(1)}`);
                }
                ws.send(JSON.stringify({
                  type: 'input_audio_buffer.append',
                  audio: audioBase64,
                }));
              }
              // Commit audio and request response
              ws.send(JSON.stringify({ type: 'input_audio_buffer.commit' }));
              ws.send(JSON.stringify({ type: 'response.create' }));
            } else {
              // Text-to-speech mode: send text as conversation item
              ws.send(JSON.stringify({
                type: 'conversation.item.create',
                item: {
                  type: 'message',
                  role: 'user',
                  content: [{
                    type: 'input_text',
                    text: compiledPrompt,
                  }],
                },
              }));
              ws.send(JSON.stringify({ type: 'response.create' }));
            }
            break;

          case 'response.audio.delta':
            if (event.delta) {
              audioChunks.push(Buffer.from(event.delta, 'base64'));
            }
            break;

          case 'response.audio_transcript.delta':
            if (event.delta) {
              responseText += event.delta;
            }
            break;

          case 'response.done':
            responseComplete = true;
            clearTimeout(timeout);
            ws.close();

            // Save audio artifacts
            const audioArtifacts: ArtifactRef[] = [];
            if (audioChunks.length > 0) {
              const combinedPcm = Buffer.concat(audioChunks);
              const wavData = pcm16ToWav(combinedPcm);
              const artifact = artifactManager.saveAudio(rowIndex, 0, wavData, 'wav');
              audioArtifacts.push(artifact);
            }

            resolve({
              transcript: responseText,
              audioArtifacts,
              latencyMs: Date.now() - startTime,
            });
            break;

          case 'error':
            clearTimeout(timeout);
            ws.close();
            reject(new Error(`Realtime API error: ${event.error?.message || 'Unknown error'}`));
            break;
        }
      } catch (err) {
        clearTimeout(timeout);
        ws.close();
        reject(err);
      }
    });

    ws.on('error', (err) => {
      clearTimeout(timeout);
      reject(new Error(`WebSocket error: ${err.message}`));
    });

    ws.on('close', () => {
      clearTimeout(timeout);
      if (!responseComplete) {
        reject(new Error('WebSocket closed before response completed'));
      }
    });
  });
}

/**
 * Result from image generation.
 */
export interface ImageResult {
  /** Generated image artifacts */
  imageArtifacts: ArtifactRef[];
  /** Revised prompt (if any) */
  revisedPrompt?: string;
  /** Processing latency in ms */
  latencyMs: number;
}

/**
 * Computes SHA256 hash of a buffer.
 */
function computeSha256(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Reads an image file and returns its buffer.
 */
function readImageFile(filePath: string, projectRoot: string): Buffer {
  const fullPath = filePath.startsWith('/') ? filePath : join(projectRoot, filePath);
  if (!existsSync(fullPath)) {
    throw new Error(`Image file not found: ${fullPath}`);
  }
  return readFileSync(fullPath);
}

/**
 * Resolves an image source reference from config or dataset row.
 * Supports patterns like 'images[0]', 'images[1]', or direct paths.
 */
function resolveImageSource(
  source: string | undefined,
  row: DatasetRow,
  projectRoot: string,
  defaultIndex: number = 0
): Buffer | null {
  // Default to images[defaultIndex] if source is not specified
  const effectiveSource = source ?? `images[${defaultIndex}]`;

  // Check if it's an images[N] pattern
  const match = effectiveSource.match(/^images\[(\d+)\]$/);
  if (match) {
    const index = parseInt(match[1], 10);
    if (!row.images || index >= row.images.length) {
      return null;
    }
    return readImageFile(row.images[index].path, projectRoot);
  }

  // Treat as a direct path
  try {
    return readImageFile(effectiveSource, projectRoot);
  } catch {
    return null;
  }
}

type ImageFormat = 'png' | 'jpeg' | 'webp';

/**
 * Downloads an image from a URL and detects format from content-type.
 * Returns both the image data and detected format.
 */
async function downloadImage(url: string): Promise<{ data: Buffer; format: ImageFormat }> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download image: ${response.status}`);
  }

  // Detect format from content-type header
  const contentType = response.headers.get('content-type') || '';
  let format: ImageFormat = 'png'; // default

  if (contentType.includes('image/jpeg') || contentType.includes('image/jpg')) {
    format = 'jpeg';
  } else if (contentType.includes('image/webp')) {
    format = 'webp';
  } else if (contentType.includes('image/png')) {
    format = 'png';
  }
  // Note: gif and other formats fall back to png

  const arrayBuffer = await response.arrayBuffer();
  return { data: Buffer.from(arrayBuffer), format };
}

/**
 * Extracts image dimensions from buffer by reading format-specific headers.
 * Supports PNG, JPEG, and WebP formats.
 */
function getImageDimensions(data: Buffer): { width: number; height: number } | null {
  try {
    // PNG: Width and height are at bytes 16-23 in IHDR chunk
    if (data.length >= 24 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4E && data[3] === 0x47) {
      const width = data.readUInt32BE(16);
      const height = data.readUInt32BE(20);
      return { width, height };
    }

    // JPEG: Need to parse SOF0/SOF2 markers for dimensions
    if (data.length >= 2 && data[0] === 0xFF && data[1] === 0xD8) {
      let offset = 2;
      while (offset < data.length - 8) {
        if (data[offset] !== 0xFF) {
          offset++;
          continue;
        }
        const marker = data[offset + 1];
        // SOF0 (0xC0) or SOF2 (0xC2) contain dimensions
        if (marker === 0xC0 || marker === 0xC2) {
          const height = data.readUInt16BE(offset + 5);
          const width = data.readUInt16BE(offset + 7);
          return { width, height };
        }
        // Skip to next marker
        const length = data.readUInt16BE(offset + 2);
        offset += 2 + length;
      }
    }

    // WebP: Check RIFF/WEBP header and VP8/VP8L chunk
    if (data.length >= 30 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') {
      const chunkType = data.toString('ascii', 12, 16);
      if (chunkType === 'VP8 ' && data.length >= 30) {
        // Lossy WebP
        const width = data.readUInt16LE(26) & 0x3FFF;
        const height = data.readUInt16LE(28) & 0x3FFF;
        return { width, height };
      } else if (chunkType === 'VP8L' && data.length >= 25) {
        // Lossless WebP
        const bits = data.readUInt32LE(21);
        const width = (bits & 0x3FFF) + 1;
        const height = ((bits >> 14) & 0x3FFF) + 1;
        return { width, height };
      }
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Saves an image artifact with extended metadata.
 */
function saveImageWithMetadata(
  artifactManager: ArtifactManager,
  rowIndex: number,
  imageIndex: number,
  data: Buffer,
  format: string,
  options?: { sourceUrl?: string }
): ArtifactRef {
  const artifact = artifactManager.saveImage(rowIndex, imageIndex, data, format);

  // Add extended metadata
  artifact.format = format;
  artifact.sha256 = computeSha256(data);
  if (options?.sourceUrl) {
    artifact.sourceUrl = options.sourceUrl;
  }

  // Extract and add image dimensions
  const dimensions = getImageDimensions(data);
  if (dimensions) {
    artifact.width = dimensions.width;
    artifact.height = dimensions.height;
  }

  return artifact;
}

/**
 * Checks if a model is a Gemini image generation model.
 * Supported models:
 * - gemini-2.5-flash-image (Nano Banana)
 * - gemini-3-pro-image-preview (Nano Banana Pro)
 */
function isGeminiImageModel(model: string): boolean {
  return model === 'gemini-2.5-flash-image' ||
         model === 'gemini-3-pro-image-preview';
}

/**
 * Executes image generation using Google's Gemini API (Nano Banana / Nano Banana Pro).
 * Uses the generateContent endpoint with responseModalities: ["TEXT", "IMAGE"]
 */
async function executeGeminiImageGeneration(
  compiledPrompt: string,
  config: ImageRunnerConfig,
  apiKey: string,
  inputImages?: Buffer[]
): Promise<{ images: Buffer[]; text?: string }> {
  const model = config.model || 'gemini-2.5-flash-image';
  const baseUrl = 'https://generativelanguage.googleapis.com/v1beta';

  // Build content parts
  const parts: Array<{ text?: string; inline_data?: { mime_type: string; data: string } }> = [];

  // Add input images if provided (for editing)
  if (inputImages && inputImages.length > 0) {
    for (const imgBuffer of inputImages) {
      parts.push({
        inline_data: {
          mime_type: 'image/png',
          data: imgBuffer.toString('base64'),
        },
      });
    }
  }

  // Add text prompt
  parts.push({ text: compiledPrompt });

  // Build generation config for image output
  const generationConfig: Record<string, unknown> = {
    responseModalities: ['TEXT', 'IMAGE'],
  };

  // Build imageConfig for aspect ratio and size
  const imageConfig: Record<string, string> = {};

  // Add image size for Nano Banana Pro (gemini-3-pro-image-preview)
  if (model === 'gemini-3-pro-image-preview' && config.size) {
    // Map common sizes to Gemini imageSize values (1K, 2K, 4K)
    const sizeMap: Record<string, string> = {
      '1024x1024': '1K',
      '2048x2048': '2K',
      '4096x4096': '4K',
    };
    imageConfig.imageSize = sizeMap[config.size] || '2K';
  }

  // Add aspect ratio if specified
  if (config.aspectRatio) {
    imageConfig.aspectRatio = config.aspectRatio;
  }

  // Only include imageConfig if it has properties
  if (Object.keys(imageConfig).length > 0) {
    generationConfig.imageConfig = imageConfig;
  }

  const body = {
    contents: [{ parts }],
    generationConfig,
  };

  const response = await fetch(
    `${baseUrl}/models/${model}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Gemini Image API error: ${response.status} - ${errorBody}`);
  }

  interface GeminiImageResponse {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          text?: string;
          // API returns camelCase (inlineData), not snake_case (inline_data)
          inlineData?: { mimeType: string; data: string };
        }>;
      };
    }>;
  }

  const data = await response.json() as GeminiImageResponse;

  // Debug: log the response structure
  if (process.env.DEBUG_GEMINI_IMAGE) {
    console.error('Gemini response:', JSON.stringify(data, null, 2));
  }

  const candidate = data.candidates?.[0];
  const responseParts = candidate?.content?.parts || [];

  // Extract images and text from response
  const images: Buffer[] = [];
  let text: string | undefined;

  for (const part of responseParts) {
    if (part.inlineData?.data) {
      images.push(Buffer.from(part.inlineData.data, 'base64'));
    }
    if (part.text) {
      text = part.text;
    }
  }

  if (images.length === 0) {
    // Include more details in the error
    const errorDetails = candidate
      ? `Got ${responseParts.length} parts, none with inline_data`
      : `No candidates in response. Response keys: ${Object.keys(data).join(', ')}`;
    throw new Error(`Gemini Image API returned no images. ${errorDetails}`);
  }

  return { images, text };
}

/**
 * Executes an image generation using OpenAI's Images API.
 */
async function executeImageGeneration(
  compiledPrompt: string,
  config: ImageRunnerConfig,
  apiKey: string
): Promise<{ data: Array<{ b64_json?: string; url?: string; revised_prompt?: string }> }> {
  const model = config.model || 'gpt-image-1';
  const size = config.size || '1024x1024';
  const quality = config.quality || 'auto';
  const n = config.n || 1;

  // Build request body for GPT Image models
  const body: Record<string, unknown> = {
    model,
    prompt: compiledPrompt,
    n,
  };

  if (size !== 'auto') {
    body.size = size;
  }

  if (quality !== 'auto') {
    body.quality = quality;
  }

  if (config.background) {
    body.background = config.background;
  }

  if (config.outputFormat) {
    body.output_format = config.outputFormat;
  }

  const response = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Image API error: ${response.status} - ${errorBody}`);
  }

  return response.json() as Promise<{ data: Array<{ b64_json?: string; url?: string; revised_prompt?: string }> }>;
}

/**
 * Executes an image edit using OpenAI's Images Edit API.
 */
async function executeImageEditApi(
  imageBuffer: Buffer,
  maskBuffer: Buffer | null,
  compiledPrompt: string,
  config: ImageRunnerConfig,
  apiKey: string
): Promise<{ data: Array<{ b64_json?: string; url?: string; revised_prompt?: string }> }> {
  const model = config.model || 'gpt-image-1';
  const size = config.size || '1024x1024';
  const n = config.n || 1;
  const responseFormat = config.responseFormat || 'b64_json';

  // Create FormData for multipart upload
  const formData = new FormData();

  // Add image as a Blob
  const imageBlob = new Blob([imageBuffer], { type: 'image/png' });
  formData.append('image', imageBlob, 'image.png');

  // Add mask if provided
  if (maskBuffer) {
    const maskBlob = new Blob([maskBuffer], { type: 'image/png' });
    formData.append('mask', maskBlob, 'mask.png');
  }

  formData.append('prompt', compiledPrompt);
  formData.append('model', model);
  formData.append('n', String(n));

  if (size !== 'auto') {
    formData.append('size', size);
  }

  if (config.quality) {
    formData.append('quality', config.quality);
  }

  if (config.background) {
    formData.append('background', config.background);
  }

  formData.append('output_format', config.outputFormat || 'png');

  const response = await fetch('https://api.openai.com/v1/images/edits', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
    },
    body: formData,
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Image Edit API error: ${response.status} - ${errorBody}`);
  }

  return response.json() as Promise<{ data: Array<{ b64_json?: string; url?: string; revised_prompt?: string }> }>;
}

/**
 * Executes an image evaluation using OpenAI's Images API or Google's Gemini API.
 * Supports both generation and edit modes.
 * Automatically detects provider based on model name.
 */
export async function executeImageEval(
  row: DatasetRow,
  rowIndex: number,
  compiledPrompt: string,
  config: ImageRunnerConfig,
  artifactManager: ArtifactManager,
  apiKey: string,
  projectRoot?: string
): Promise<ImageResult> {
  const startTime = Date.now();
  const mode = config.mode || 'generate';
  const outputFormat = config.outputFormat || 'png';
  const model = config.model || 'gpt-image-1';

  // Check if this is a Gemini model
  if (isGeminiImageModel(model)) {
    return executeGeminiImageEval(row, rowIndex, compiledPrompt, config, artifactManager, apiKey, projectRoot);
  }

  // OpenAI path
  let result: { data: Array<{ b64_json?: string; url?: string; revised_prompt?: string }> };

  if (mode === 'edit') {
    // Edit mode requires projectRoot to resolve image sources
    if (!projectRoot) {
      throw new Error('Image edit mode requires projectRoot to resolve image sources');
    }

    // Resolve base image
    const imageBuffer = resolveImageSource(
      config.edit?.imageSource,
      row,
      projectRoot,
      0
    );

    if (!imageBuffer) {
      throw new Error('Image edit mode requires a base image. Ensure dataset row has images or specify edit.imageSource');
    }

    // Resolve mask (optional based on allowMissingMask)
    const maskBuffer = resolveImageSource(
      config.edit?.maskSource,
      row,
      projectRoot,
      1
    );

    // Enforce mask requirement unless explicitly allowed to be missing
    if (!maskBuffer && config.edit?.allowMissingMask !== true) {
      // Check if a mask was expected (explicitly configured or second image in row)
      const maskWasExpected = config.edit?.maskSource || (row.images && row.images.length > 1);
      if (maskWasExpected) {
        throw new Error(
          'Image edit mode requires a mask but none was found. ' +
          'Provide edit.maskSource pointing to a valid mask image, or set allow_missing_mask: true to allow full-image edits.'
        );
      }
      // No mask configured and none expected - proceed with full-image edit
      console.log(`[image-edit] No mask provided, proceeding with full-image edit`);
    }

    result = await executeImageEditApi(imageBuffer, maskBuffer, compiledPrompt, config, apiKey);
  } else {
    // Generation mode
    result = await executeImageGeneration(compiledPrompt, config, apiKey);
  }

  // Save image artifacts
  const imageArtifacts: ArtifactRef[] = [];
  for (let i = 0; i < result.data.length; i++) {
    const item = result.data[i];
    let imageData: Buffer;
    let sourceUrl: string | undefined;
    let actualFormat: ImageFormat = outputFormat as ImageFormat; // Default to configured output format

    if (item.b64_json) {
      imageData = Buffer.from(item.b64_json, 'base64');
      // For b64_json, use the configured outputFormat
    } else if (item.url) {
      // Download image from URL and detect actual format from content-type
      sourceUrl = item.url;
      const downloaded = await downloadImage(item.url);
      imageData = downloaded.data;
      actualFormat = downloaded.format; // Use detected format from URL response
    } else {
      throw new Error('Image API response missing both b64_json and url');
    }

    const artifact = saveImageWithMetadata(
      artifactManager,
      rowIndex,
      i,
      imageData,
      actualFormat,
      { sourceUrl }
    );
    imageArtifacts.push(artifact);
  }

  return {
    imageArtifacts,
    revisedPrompt: result.data[0]?.revised_prompt,
    latencyMs: Date.now() - startTime,
  };
}

/**
 * Executes an image evaluation using Google's Gemini API (Nano Banana / Nano Banana Pro).
 * Supports both generation and edit modes through the same generateContent endpoint.
 */
async function executeGeminiImageEval(
  row: DatasetRow,
  rowIndex: number,
  compiledPrompt: string,
  config: ImageRunnerConfig,
  artifactManager: ArtifactManager,
  apiKey: string,
  projectRoot?: string
): Promise<ImageResult> {
  const startTime = Date.now();
  const mode = config.mode || 'generate';
  const outputFormat = config.outputFormat || 'png';

  // Collect input images for edit mode
  let inputImages: Buffer[] | undefined;

  if (mode === 'edit') {
    if (!projectRoot) {
      throw new Error('Image edit mode requires projectRoot to resolve image sources');
    }

    inputImages = [];

    // Resolve base image
    const imageBuffer = resolveImageSource(
      config.edit?.imageSource,
      row,
      projectRoot,
      0
    );

    if (!imageBuffer) {
      throw new Error('Image edit mode requires a base image. Ensure dataset row has images or specify edit.imageSource');
    }
    inputImages.push(imageBuffer);

    // Resolve additional reference images if available
    // Gemini supports up to 14 reference images
    if (row.images && row.images.length > 1) {
      for (let i = 1; i < Math.min(row.images.length, 14); i++) {
        const additionalImage = resolveImageSource(`images[${i}]`, row, projectRoot, i);
        if (additionalImage) {
          inputImages.push(additionalImage);
        }
      }
    }
  }

  // Call Gemini API
  const geminiResult = await executeGeminiImageGeneration(
    compiledPrompt,
    config,
    apiKey,
    inputImages
  );

  // Save image artifacts
  const imageArtifacts: ArtifactRef[] = [];
  for (let i = 0; i < geminiResult.images.length; i++) {
    const artifact = saveImageWithMetadata(
      artifactManager,
      rowIndex,
      i,
      geminiResult.images[i],
      outputFormat
    );
    imageArtifacts.push(artifact);
  }

  return {
    imageArtifacts,
    revisedPrompt: geminiResult.text, // Gemini returns text description instead of revised_prompt
    latencyMs: Date.now() - startTime,
  };
}

/**
 * Resolves media references in a dataset row to their actual content.
 * Used for preparing variables for prompt compilation.
 */
export function resolveMediaRefs(
  row: DatasetRow,
  projectRoot: string
): Record<string, unknown> {
  const vars: Record<string, unknown> = { ...row.input };

  // Add top-level audio references
  if (row.audio && row.audio.length > 0) {
    vars.audio = row.audio.map((ref: MediaRef) => ({
      ...ref,
      // Add resolved path for convenience
      resolvedPath: ref.path.startsWith('/') ? ref.path : join(projectRoot, ref.path),
    }));
  }

  // Add top-level image references
  if (row.images && row.images.length > 0) {
    vars.images = row.images.map((ref: MediaRef) => ({
      ...ref,
      resolvedPath: ref.path.startsWith('/') ? ref.path : join(projectRoot, ref.path),
    }));
  }

  return vars;
}
