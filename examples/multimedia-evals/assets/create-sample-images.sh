#!/bin/bash
# Creates sample PNG images for image edit testing using ImageMagick
#
# Usage:
#   cd examples/multimedia-evals/assets
#   ./create-sample-images.sh
#
# Requires: ImageMagick (convert command)
# Install on macOS: brew install imagemagick
# Install on Ubuntu: sudo apt-get install imagemagick

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Check if ImageMagick is available
if ! command -v convert &> /dev/null; then
    echo "Error: ImageMagick (convert command) is not installed."
    echo ""
    echo "Install with:"
    echo "  macOS:  brew install imagemagick"
    echo "  Ubuntu: sudo apt-get install imagemagick"
    echo ""
    echo "Or download any 512x512 or 1024x1024 PNG images and name them:"
    echo "  - sample-base.png  (the image to edit)"
    echo "  - sample-mask.png  (white = editable, black = keep)"
    exit 1
fi

echo "Creating sample-base.png (512x512 landscape scene)..."
convert -size 512x512 \
    xc:skyblue \
    -fill '#87CEEB' -draw "rectangle 0,0 512,200" \
    -fill '#E0F7FA' -draw "rectangle 0,200 512,350" \
    -fill '#228B22' -draw "rectangle 0,350 512,512" \
    -fill '#8B4513' -draw "rectangle 400,280 430,380" \
    -fill '#228B22' -draw "circle 415,250 415,310" \
    -fill '#D2691E' -draw "rectangle 100,300 220,380" \
    -fill '#8B0000' -draw "polygon 80,300 160,240 240,300" \
    -fill '#87CEEB' -draw "rectangle 120,320 150,350" \
    -fill '#87CEEB' -draw "rectangle 170,320 200,350" \
    "$SCRIPT_DIR/sample-base.png"

echo "Creating sample-mask.png (top 200px editable)..."
convert -size 512x512 \
    xc:black \
    -fill white -draw "rectangle 0,0 512,200" \
    "$SCRIPT_DIR/sample-mask.png"

echo ""
echo "Done! Created:"
echo "  - $SCRIPT_DIR/sample-base.png"
echo "  - $SCRIPT_DIR/sample-mask.png"
echo ""
echo "The mask marks the top portion (sky) as editable."
echo "Use the image-edit-eval to test editing the sky!"
