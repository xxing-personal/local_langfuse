# VS Code Extension Build & Install Guide

This guide walks you through building and installing the PromptOps VS Code extension.

## Prerequisites

### Required Software

1. **Node.js 18+**
   ```bash
   node --version  # Should be v18.x or higher
   ```

2. **npm** (comes with Node.js)
   ```bash
   npm --version
   ```

3. **Python 3.9+** (for the backend)
   ```bash
   python3 --version
   ```

4. **VS Code** (obviously!)

---

## Quick Start (TL;DR)

```bash
# 1. Install dependencies
cd packages/extension
npm install

# 2. Build the extension
npm run build

# 3. Package as VSIX
npm run package

# 4. Install in VS Code
code --install-extension promptops-vscode-*.vsix

# 5. Start Python backend (required for LLM features)
cd ../cli
source .venv/bin/activate
promptops serve
```

---

## Step-by-Step Guide

### Step 1: Install Dependencies

```bash
cd /Users/xingxing/src/local_langfuse/packages/extension
npm install
```

This installs:
- TypeScript compiler
- esbuild (bundler)
- React and related libraries
- better-sqlite3 (native SQLite binding)
- VS Code extension APIs

**Note**: `better-sqlite3` is a native module that requires compilation. If you see errors, you may need:
```bash
# macOS: Install Xcode command line tools
xcode-select --install

# Ubuntu/Debian
sudo apt-get install build-essential python3
```

### Step 2: Build the Extension

There are two build modes:

#### Development Build (faster, includes source maps)
```bash
npm run build
```

#### Production Build (optimized, minified)
```bash
npm run build:prod
```

**What happens during build:**
1. TypeScript is compiled to JavaScript
2. Code is bundled with esbuild
3. React webviews are built
4. Native modules (better-sqlite3) are copied

### Step 3: Rebuild Native Modules (if needed)

VS Code runs on Electron, which may have a different Node.js ABI version. If you see errors about `better_sqlite3.node`, rebuild:

```bash
npm run rebuild:native
```

This compiles `better-sqlite3` specifically for VS Code's Electron version.

### Step 4: Package as VSIX

Create an installable `.vsix` file:

```bash
npm run package
```

This runs:
1. `rebuild:native` - Ensures native modules are compatible
2. `build:prod` - Creates optimized build
3. `vsce package` - Creates the `.vsix` file

Output: `promptops-vscode-0.1.7.vsix` (version may vary)

### Step 5: Install the Extension

#### Option A: Via Command Line
```bash
code --install-extension promptops-vscode-0.1.7.vsix
```

#### Option B: Via VS Code UI
1. Open VS Code
2. Press `Cmd+Shift+P` (Mac) or `Ctrl+Shift+P` (Windows/Linux)
3. Type "Install from VSIX"
4. Select `Extensions: Install from VSIX...`
5. Navigate to and select the `.vsix` file

#### Option C: Drag and Drop
Simply drag the `.vsix` file into VS Code's Extensions view.

### Step 6: Reload VS Code

After installation, reload VS Code:
- Press `Cmd+Shift+P` → "Developer: Reload Window"
- Or simply close and reopen VS Code

---

## Setting Up the Python Backend

The extension needs the Python backend for LLM operations.

### Install Python CLI

```bash
cd /Users/xingxing/src/local_langfuse/packages/cli

# Create virtual environment
python3 -m venv .venv

# Activate it
source .venv/bin/activate  # Mac/Linux
# or: .venv\Scripts\activate  # Windows

# Install the package
pip install -e .
```

### Configure LLM Authentication

```bash
# Option 1: Google Cloud (Vertex AI)
gcloud auth application-default login

# Option 2: Gemini API key
export GEMINI_API_KEY=your-api-key
```

### Start the Backend Server

```bash
# Make sure venv is activated
source .venv/bin/activate

# Start server (default port 8000)
promptops serve

# Or specify a custom port
promptops serve --port 8765
```

Keep this terminal running while using the extension.

---

## Development Workflow

### Watch Mode (Auto-rebuild)

For active development, use watch mode:

```bash
# Terminal 1: Watch extension code
cd packages/extension
npm run watch

# Terminal 2: Run Python backend
cd packages/cli
source .venv/bin/activate
promptops serve
```

### Testing in VS Code

1. Open the extension folder in VS Code
2. Press `F5` to launch Extension Development Host
3. A new VS Code window opens with your extension loaded
4. Make changes → Save → Extension auto-reloads

### Debugging

Add breakpoints in VS Code and use the Debug view (`Cmd+Shift+D`) to:
- Launch Extension Host
- Attach to running extension
- View console output

---

## Troubleshooting

### Error: "better_sqlite3.node was compiled against a different Node.js version"

```bash
# Rebuild native modules for Electron
cd packages/extension
npm run rebuild:native
```

### Error: "Cannot find module 'better-sqlite3'"

```bash
# Reinstall dependencies
rm -rf node_modules
npm install
```

### Extension not showing in VS Code

1. Check if installed: `code --list-extensions | grep promptops`
2. Check VS Code logs: Help → Toggle Developer Tools → Console
3. Ensure the extension is enabled in Extensions view

### LLM features not working

1. Check if Python backend is running:
   ```bash
   curl http://127.0.0.1:8000/health
   # Should return: {"status":"ok"}
   ```

2. Check authentication:
   ```bash
   promptops llm auth
   ```

3. Test LLM directly:
   ```bash
   promptops llm test "Hello"
   ```

### Build fails with TypeScript errors

```bash
# Clean and rebuild
npm run clean
npm install
npm run build
```

---

## Build Scripts Reference

| Script | Description |
|--------|-------------|
| `npm run build` | Development build |
| `npm run build:prod` | Production build (minified) |
| `npm run build:webviews` | Build React webviews only |
| `npm run rebuild:native` | Rebuild native modules for Electron |
| `npm run watch` | Watch mode (auto-rebuild on change) |
| `npm run package` | Create .vsix installer |
| `npm run clean` | Remove build artifacts |
| `npm run lint` | Run ESLint |

---

## Project Structure

```
packages/extension/
├── src/                    # TypeScript source
│   ├── extension.ts        # Entry point
│   ├── services/           # Database, Python bridge
│   ├── views/              # Tree views
│   ├── webviews/           # React webviews
│   └── utils/              # Utilities
├── dist/                   # Built extension (generated)
│   ├── extension.js        # Bundled extension
│   └── webviews/           # Built webviews
├── syntaxes/               # Syntax highlighting
├── media/                  # Icons, images
├── scripts/                # Build scripts
├── package.json            # Extension manifest
├── tsconfig.json           # TypeScript config
├── esbuild.mjs             # Build configuration
└── *.vsix                  # Packaged extension (generated)
```

---

## Publishing (Optional)

To publish to VS Code Marketplace:

1. Create a publisher account at https://marketplace.visualstudio.com/manage

2. Get a Personal Access Token (PAT) from Azure DevOps

3. Login with vsce:
   ```bash
   npx vsce login <publisher-name>
   ```

4. Publish:
   ```bash
   npx vsce publish
   ```

---

## Summary

```bash
# Complete build and install workflow
cd /Users/xingxing/src/local_langfuse/packages/extension

# Install deps
npm install

# Build and package
npm run package

# Install
code --install-extension promptops-vscode-*.vsix

# Start backend (in another terminal)
cd ../cli && source .venv/bin/activate && promptops serve
```

Now open a folder in VS Code and run `PromptOps: Initialize Database` from the Command Palette (`Cmd+Shift+P`)!

