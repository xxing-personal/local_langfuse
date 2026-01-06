from mcp.server.fastmcp import FastMCP
import subprocess
import json
import os
from typing import List, Dict, Any

# Initialize the MCP server
mcp = FastMCP("Slides Generator")

@mcp.tool()
def plan_slide_deck(content_file: str, num_slides: int = 4) -> List[Dict[str, str]]:
    """
    Plans a slide deck based on a content file using the local Gemini CLI.
    
    Args:
        content_file: Absolute path to the markdown file containing the content.
        num_slides: Number of slides to plan (default: 4).
        
    Returns:
        A list of slide definitions, each containing a 'title', 'content_points', and 'image_prompt'.
    """
    prompt = f"""
    Read the content from the file provided below and create a plan for a {num_slides}-slide presentation.
    For each slide, provide:
    1. A Title
    2. Bullet points for content (keep it concise, max 3-4 bullets)
    3. A detailed image generation prompt to visualize the concept of the slide.
    
    Format the output strictly as a JSON list of objects with keys: "title", "content_points" (list of strings), "image_prompt".
    Do not include any markdown formatting or code blocks in the output, just raw JSON.
    
    Content File: {content_file}
    """
    
    try:
        # Use a simpler prompt for the CLI if it doesn't support file reading directly
        # Here we assume the CLI can handle the instruction. 
        # Ideally, we would read the file content and pass it, but let's try to pass the path if the CLI supports it,
        # or read it here.
        if os.path.exists(content_file):
            with open(content_file, 'r') as f:
                file_content = f.read()
            
            full_prompt = prompt.replace(f"Content File: {content_file}", f"Content:\n{file_content[:10000]}") # Truncate if too long
        else:
            return [{"error": f"File not found: {content_file}"}]

        # Call local Gemini CLI
        # Adjust 'gemini' to the actual executable name in your path
        result = subprocess.run(
            ["gemini", "generate", full_prompt], 
            capture_output=True, 
            text=True, 
            check=True
        )
        
        # Clean up output to ensure it's valid JSON
        output_text = result.stdout.strip()
        if output_text.startswith("```json"):
            output_text = output_text[7:]
        if output_text.endswith("```"):
            output_text = output_text[:-3]
            
        return json.loads(output_text)
        
    except subprocess.CalledProcessError as e:
        return [{"error": f"Gemini CLI failed: {e.stderr}"}]
    except json.JSONDecodeError:
        return [{"error": "Failed to parse JSON response from Gemini CLI", "raw_output": output_text}]
    except Exception as e:
        return [{"error": f"Unexpected error: {str(e)}"}]

@mcp.tool()
def generate_slide_image(prompt: str, output_path: str) -> str:
    """
    Generates an image for a slide using 'nano banana pro'.
    
    Args:
        prompt: The image generation prompt.
        output_path: Absolute path where the image should be saved (e.g., /path/to/slide_1.png).
        
    Returns:
        Status message indicating success or failure.
    """
    try:
        # Ensure directory exists
        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        
        # Call nano-banana-pro CLI
        # Assuming syntax: nano-banana-pro --prompt "prompt" --output "output_path"
        cmd = [
            "nano-banana-pro",
            "--prompt", prompt,
            "--output", output_path,
            "--width", "1920",
            "--height", "1080"  # standard slide aspect ratio
        ]
        
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            check=True
        )
        
        return f"Successfully generated image at {output_path}"
        
    except subprocess.CalledProcessError as e:
        return f"Image generation failed: {e.stderr}"
    except Exception as e:
        return f"Error: {str(e)}"

if __name__ == "__main__":
    mcp.run()
