import axios, { AxiosError } from 'axios';
import * as vscode from 'vscode';

/**
 * Bridge to communicate with the Python backend server.
 * Routes LLM calls and write operations through Python for consistency.
 */
export class PythonBridge {
  private baseUrl: string;
  private timeout: number = 60000; // 60 second timeout for LLM calls

  constructor(port: number = 8000) {
    this.baseUrl = `http://127.0.0.1:${port}`;
  }

  /**
   * Set the server port (useful if server runs on different port).
   */
  setPort(port: number): void {
    this.baseUrl = `http://127.0.0.1:${port}`;
  }

  /**
   * Check if the Python server is running.
   */
  async isServerRunning(): Promise<boolean> {
    try {
      const response = await axios.get(`${this.baseUrl}/health`, { timeout: 2000 });
      return response.data?.status === 'ok';
    } catch {
      return false;
    }
  }

  /**
   * Get server info including available models.
   */
  async getServerInfo(): Promise<{
    version: string;
    db_path: string;
    models: Array<{ id: string; name: string; provider: string }>;
  }> {
    const response = await axios.get(`${this.baseUrl}/info`, { timeout: 5000 });
    return response.data;
  }

  // ============== Prompt Operations ==============

  /**
   * Import a prompt from a file path.
   * Supports both .prompt.md and .yaml files.
   */
  async importPrompt(
    filePath: string,
    options?: { promptName?: string; label?: string }
  ): Promise<{ id: string; version_id: string; version_int: number }> {
    const response = await axios.post(
      `${this.baseUrl}/prompts/import`,
      {
        file_path: filePath,
        prompt_name: options?.promptName,
        label: options?.label,
      },
      { timeout: 10000 }
    );
    return response.data;
  }

  /**
   * Add a prompt from a file with an optional message.
   * Similar to import but with explicit message support.
   */
  async addPrompt(params: {
    filePath: string;
    promptToImport?: string;
    message?: string;
    label?: string;
  }): Promise<{
    id: string;
    version_int: number;
    action: 'created' | 'updated';
    message?: string;
  }> {
    const response = await axios.post(
      `${this.baseUrl}/prompts/add`,
      {
        file_path: params.filePath,
        prompt_to_import: params.promptToImport,
        message: params.message,
        label: params.label,
      },
      { timeout: 10000 }
    );
    return response.data;
  }

  /**
   * Diff a prompt file against the database version.
   */
  async diffPrompt(params: {
    filePath: string;
    promptName?: string;
    version?: number;
  }): Promise<{
    has_changes: boolean;
    prompt_name: string;
    file_content: string;
    db_content: string | null;
    db_version: number | null;
    diff_lines: string[];
    additions: number;
    deletions: number;
  }> {
    const response = await axios.post(
      `${this.baseUrl}/prompts/diff`,
      {
        file_path: params.filePath,
        prompt_name: params.promptName,
        version: params.version,
      },
      { timeout: 10000 }
    );
    return response.data;
  }

  /**
   * List all prompts defined in a file.
   * Useful for YAML files that contain multiple prompts.
   */
  async listFilePrompts(filePath: string): Promise<{
    file_path: string;
    prompts: string[];
  }> {
    const response = await axios.get(`${this.baseUrl}/prompts/list-file`, {
      params: { file_path: filePath },
      timeout: 10000,
    });
    return response.data;
  }

  /**
   * Create a new prompt.
   */
  async createPrompt(
    name: string,
    type: string,
    description?: string,
    content?: string
  ): Promise<{ id: string }> {
    const response = await axios.post(
      `${this.baseUrl}/prompts/create`,
      { name, type, description, content },
      { timeout: 10000 }
    );
    return response.data;
  }

  // ============== Compilation ==============

  /**
   * Compile a prompt template with variables.
   */
  async compile(
    promptContent: string,
    promptType: 'text' | 'chat',
    variables: Record<string, unknown>
  ): Promise<{ compiled: string | Array<{ role: string; content: string }>; prompt_type: string }> {
    const response = await axios.post(
      `${this.baseUrl}/compile`,
      {
        prompt_content: promptContent,
        prompt_type: promptType,
        variables,
      },
      { timeout: 10000 }
    );
    return response.data;
  }

  // ============== LLM Operations ==============

  /**
   * Generate text from a prompt.
   */
  async generate(params: {
    prompt: string;
    model?: string;
    temperature?: number;
    maxTokens?: number;
    systemInstruction?: string;
  }): Promise<{ content: string; model: string; usage?: Record<string, number> }> {
    const response = await axios.post(
      `${this.baseUrl}/llm/generate`,
      {
        prompt: params.prompt,
        model: params.model || 'gemini-2.5-flash',
        temperature: params.temperature ?? 0.7,
        max_tokens: params.maxTokens,
        system_instruction: params.systemInstruction,
      },
      { timeout: this.timeout }
    );
    return response.data;
  }

  /**
   * Chat completion with messages.
   */
  async chatWithMessages(params: {
    messages: Array<{ role: string; content: string }>;
    model?: string;
    temperature?: number;
    maxTokens?: number;
    systemInstruction?: string;
  }): Promise<{ content: string; model: string; usage?: Record<string, number> }> {
    const response = await axios.post(
      `${this.baseUrl}/llm/chat`,
      {
        messages: params.messages,
        model: params.model || 'gemini-2.5-flash',
        temperature: params.temperature ?? 0.7,
        max_tokens: params.maxTokens,
        system_instruction: params.systemInstruction,
      },
      { timeout: this.timeout }
    );
    return response.data;
  }

  /**
   * Compile a prompt template and send to LLM in one call.
   * This is the main method for the Playground and eval runs.
   */
  async chat(params: {
    promptContent: string;
    promptType: 'text' | 'chat';
    variables: Record<string, unknown>;
    model?: string;
    temperature?: number;
    maxTokens?: number;
  }): Promise<{ content: string; model: string; usage?: Record<string, number> }> {
    const response = await axios.post(
      `${this.baseUrl}/llm/compile-and-chat`,
      {
        prompt_content: params.promptContent,
        prompt_type: params.promptType,
        variables: params.variables,
        model: params.model || 'gemini-2.5-flash',
        temperature: params.temperature ?? 0.7,
        max_tokens: params.maxTokens,
      },
      { timeout: this.timeout }
    );
    return response.data;
  }

  /**
   * Helper to handle errors with user-friendly messages.
   */
  static getErrorMessage(error: unknown): string {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError<{ detail?: string }>;
      
      if (axiosError.code === 'ECONNREFUSED') {
        return 'Python backend not running. Start it with: promptops serve';
      }
      
      if (axiosError.code === 'ETIMEDOUT' || axiosError.code === 'ECONNABORTED') {
        return 'Request timed out. The LLM may be slow or the server is overloaded.';
      }
      
      if (axiosError.response?.data?.detail) {
        return axiosError.response.data.detail;
      }
      
      if (axiosError.response?.status === 500) {
        return 'Server error. Check the Python backend logs.';
      }
    }
    
    return (error as Error).message || 'Unknown error';
  }
}

