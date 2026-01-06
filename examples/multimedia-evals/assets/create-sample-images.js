#!/usr/bin/env node
/**
 * Creates sample PNG images for image edit testing.
 *
 * Usage:
 *   node create-sample-images.js
 *
 * Creates:
 *   - sample-base.png: A simple 512x512 image with a gradient sky and green ground
 *   - sample-mask.png: A 512x512 mask with white area in the top (editable region)
 */

const fs = require('fs');
const path = require('path');
const { createCanvas } = require('canvas');

function createBaseImage() {
  const canvas = createCanvas(512, 512);
  const ctx = canvas.getContext('2d');

  // Create gradient sky
  const skyGradient = ctx.createLinearGradient(0, 0, 0, 350);
  skyGradient.addColorStop(0, '#87CEEB'); // Light blue at top
  skyGradient.addColorStop(1, '#E0F7FA'); // Very light blue at horizon
  ctx.fillStyle = skyGradient;
  ctx.fillRect(0, 0, 512, 350);

  // Draw some simple clouds
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.beginPath();
  ctx.arc(100, 80, 40, 0, Math.PI * 2);
  ctx.arc(140, 70, 50, 0, Math.PI * 2);
  ctx.arc(180, 85, 35, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(350, 120, 45, 0, Math.PI * 2);
  ctx.arc(400, 110, 55, 0, Math.PI * 2);
  ctx.arc(440, 125, 40, 0, Math.PI * 2);
  ctx.fill();

  // Draw green grass
  const grassGradient = ctx.createLinearGradient(0, 350, 0, 512);
  grassGradient.addColorStop(0, '#228B22'); // Forest green
  grassGradient.addColorStop(1, '#006400'); // Dark green
  ctx.fillStyle = grassGradient;
  ctx.fillRect(0, 350, 512, 162);

  // Draw a simple tree
  ctx.fillStyle = '#8B4513'; // Brown trunk
  ctx.fillRect(400, 280, 30, 100);

  ctx.fillStyle = '#228B22'; // Green leaves
  ctx.beginPath();
  ctx.arc(415, 250, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(380, 280, 45, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(450, 280, 45, 0, Math.PI * 2);
  ctx.fill();

  // Draw a simple house
  ctx.fillStyle = '#D2691E'; // Brown house
  ctx.fillRect(100, 300, 120, 80);

  ctx.fillStyle = '#8B0000'; // Dark red roof
  ctx.beginPath();
  ctx.moveTo(80, 300);
  ctx.lineTo(160, 240);
  ctx.lineTo(240, 300);
  ctx.closePath();
  ctx.fill();

  // Windows
  ctx.fillStyle = '#87CEEB';
  ctx.fillRect(120, 320, 30, 30);
  ctx.fillRect(170, 320, 30, 30);

  // Door
  ctx.fillStyle = '#8B4513';
  ctx.fillRect(150, 340, 25, 40);

  return canvas.toBuffer('image/png');
}

function createMaskImage() {
  const canvas = createCanvas(512, 512);
  const ctx = canvas.getContext('2d');

  // Fill with black (non-editable area)
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 512, 512);

  // White area at the top (sky area - editable)
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 512, 200);

  return canvas.toBuffer('image/png');
}

function main() {
  const assetsDir = __dirname;

  try {
    // Try to use canvas
    require('canvas');

    console.log('Creating sample-base.png...');
    const baseImage = createBaseImage();
    fs.writeFileSync(path.join(assetsDir, 'sample-base.png'), baseImage);
    console.log('Created sample-base.png');

    console.log('Creating sample-mask.png...');
    const maskImage = createMaskImage();
    fs.writeFileSync(path.join(assetsDir, 'sample-mask.png'), maskImage);
    console.log('Created sample-mask.png');

    console.log('\nDone! Sample images created in assets/ directory.');
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND') {
      console.log('Note: The "canvas" package is not installed.');
      console.log('To create sample images programmatically, install it with:');
      console.log('  npm install canvas');
      console.log('\nAlternatively, create images manually:');
      console.log('1. Use any 512x512 or 1024x1024 PNG image as sample-base.png');
      console.log('2. Create sample-mask.png with white areas where edits should occur');
      console.log('\nOr use ImageMagick:');
      console.log('  convert -size 512x512 xc:skyblue -fill green -draw "rectangle 0,400 512,512" sample-base.png');
      console.log('  convert -size 512x512 xc:black -fill white -draw "rectangle 0,0 512,200" sample-mask.png');
    } else {
      console.error('Error:', err.message);
    }
  }
}

main();
