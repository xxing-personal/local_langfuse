# Slides Generator MCP Server

This is a custom Model Context Protocol (MCP) server that provides tools to:
1. **Plan a slide deck** using your local **Gemini CLI**.
2. **Generate slide images** using your local **Nano Banana Pro CLI**.

## Prerequisites

1. **Python 3.10+**
2. **MCP SDK**:
   ```bash
   pip install mcp[cli]
   ```
3. **Local Tools**:
   - Ensure `gemini` is available in your PATH (or update `server.py` with the absolute path).
   - Ensure `nano-banana-pro` is available in your PATH.

## Installation

1. Navigate to this directory:
   ```bash
   cd tools/slides-mcp
   ```

2. (Optional) Create a virtual environment:
   ```bash
   python -m venv venv
   source venv/bin/activate
   pip install mcp
   ```

## Configuration

Add this server to your MCP configuration file (e.g., `claude_desktop_config.json` or your IDE's MCP settings).

**Example Configuration:**

```json
{
  "mcpServers": {
    "slides-generator": {
      "command": "python",
      "args": [
        "/absolute/path/to/your/tools/slides-mcp/server.py"
      ]
    }
  }
}
```

## Tools Provided

### `plan_slide_deck`
- **Description**: Plans a slide deck structure based on a content file.
- **Inputs**: `content_file` (path), `num_slides` (int).
- **Process**: Reads the file -> Calls `gemini generate` with a planning prompt -> Returns JSON plan.

### `generate_slide_image`
- **Description**: Generates a single slide image.
- **Inputs**: `prompt` (string), `output_path` (string).
- **Process**: Calls `nano-banana-pro --prompt "..." --output "..."`.

## Troubleshooting

- **Gemini CLI Error**: If you see "Gemini CLI failed", ensure you have authenticated with `gcloud auth login` or set your API key, and that the `gemini` command works in your terminal.
- **Image Gen Error**: If `nano-banana-pro` fails, check if the command arguments in `server.py` match your specific CLI version.
