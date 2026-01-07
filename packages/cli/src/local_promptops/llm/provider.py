"""LLM Provider using Google Vertex AI SDK."""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Optional, List, Union, TYPE_CHECKING

if TYPE_CHECKING:
    import pandas as pd

from google import genai
from google.genai import types


@dataclass
class Message:
    """Chat message."""
    role: str  # "user", "assistant", "system"
    content: str


@dataclass
class GenerateResponse:
    """Response from generate_content."""
    text: str
    usage: Optional[dict] = None


@dataclass
class EvalResult:
    """Result from Vertex AI evaluation."""
    summary_metrics: dict
    metrics_table: "pd.DataFrame"  # pandas DataFrame
    raw_result: object = None
    
    def show(self):
        """Show detailed visualization (if available)."""
        if self.raw_result and hasattr(self.raw_result, 'show'):
            self.raw_result.show()


# Default configuration
DEFAULT_PROJECT_ID = "prompt-483522"
DEFAULT_LOCATION = "us-central1"
DEFAULT_MODEL = "gemini-2.5-flash"


class LLMProvider:
    """
    LLM Provider using Google Vertex AI or Gemini API.
    
    Authentication options:
    1. Vertex AI (default): Uses Application Default Credentials
       - Run: gcloud auth application-default login
       - Or set GOOGLE_APPLICATION_CREDENTIALS env var
       
    2. Gemini API: Set GEMINI_API_KEY or GOOGLE_API_KEY env var
       - Get key from: https://aistudio.google.com/app/apikey
    
    Usage:
        provider = LLMProvider()
        
        # Simple text generation
        response = provider.generate("What is Python?")
        print(response.text)
        
        # Chat with messages
        messages = [
            Message(role="system", content="You are a helpful assistant."),
            Message(role="user", content="Hello!"),
        ]
        response = provider.chat(messages)
        print(response.text)
    """
    
    def __init__(
        self,
        project_id: str = DEFAULT_PROJECT_ID,
        location: str = DEFAULT_LOCATION,
        model: str = DEFAULT_MODEL,
        api_key: Optional[str] = None,
        use_vertexai: Optional[bool] = None,
    ):
        """
        Initialize the LLM provider.
        
        Args:
            project_id: GCP project ID (for Vertex AI)
            location: GCP region (e.g., us-central1)
            model: Model name (e.g., gemini-2.5-flash)
            api_key: Gemini API key (if not using Vertex AI)
            use_vertexai: Force Vertex AI (True) or Gemini API (False).
                          If None, auto-detect based on api_key presence.
        """
        self.project_id = project_id
        self.location = location
        self.model = model
        self._client: Optional[genai.Client] = None
        
        # Determine authentication method
        self._api_key = api_key or os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
        
        if use_vertexai is not None:
            self._use_vertexai = use_vertexai
        else:
            # Auto-detect: use Vertex AI if no API key is provided
            self._use_vertexai = self._api_key is None
    
    @property
    def client(self) -> genai.Client:
        """Lazy-initialize the client."""
        if self._client is None:
            if self._use_vertexai:
                self._client = genai.Client(
                    vertexai=True,
                    project=self.project_id,
                    location=self.location,
                )
            else:
                self._client = genai.Client(api_key=self._api_key)
        return self._client
    
    def generate(
        self,
        prompt: str,
        *,
        model: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: Optional[int] = None,
        system_instruction: Optional[str] = None,
    ) -> GenerateResponse:
        """
        Generate text from a prompt.
        
        Args:
            prompt: The input prompt
            model: Model to use (overrides default)
            temperature: Sampling temperature (0-2)
            max_tokens: Maximum tokens to generate
            system_instruction: System instruction for the model
            
        Returns:
            GenerateResponse with text and usage info
        """
        config = types.GenerateContentConfig(
            temperature=temperature,
        )
        
        if max_tokens:
            config.max_output_tokens = max_tokens
        
        if system_instruction:
            config.system_instruction = system_instruction
        
        response = self.client.models.generate_content(
            model=model or self.model,
            contents=prompt,
            config=config,
        )
        
        return GenerateResponse(
            text=response.text or "",
            usage=self._extract_usage(response),
        )
    
    def chat(
        self,
        messages: List[Message],
        *,
        model: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: Optional[int] = None,
    ) -> GenerateResponse:
        """
        Generate a response from chat messages.
        
        Args:
            messages: List of chat messages
            model: Model to use (overrides default)
            temperature: Sampling temperature (0-2)
            max_tokens: Maximum tokens to generate
            
        Returns:
            GenerateResponse with text and usage info
        """
        # Extract system instruction if present
        system_instruction = None
        chat_messages = []
        
        for msg in messages:
            if msg.role == "system":
                system_instruction = msg.content
            else:
                chat_messages.append(msg)
        
        # Build config
        config = types.GenerateContentConfig(
            temperature=temperature,
        )
        
        if max_tokens:
            config.max_output_tokens = max_tokens
        
        if system_instruction:
            config.system_instruction = system_instruction
        
        # Create chat session with history
        history = []
        for msg in chat_messages[:-1]:  # All but the last message
            role = "user" if msg.role == "user" else "model"
            history.append(types.Content(
                role=role,
                parts=[types.Part(text=msg.content)],
            ))
        
        chat = self.client.chats.create(
            model=model or self.model,
            config=config,
            history=history if history else None,
        )
        
        # Send the last message
        last_message = chat_messages[-1] if chat_messages else Message(role="user", content="")
        response = chat.send_message(last_message.content)
        
        return GenerateResponse(
            text=response.text or "",
            usage=self._extract_usage(response),
        )
    
    def generate_stream(
        self,
        prompt: str,
        *,
        model: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: Optional[int] = None,
        system_instruction: Optional[str] = None,
    ):
        """
        Stream text generation from a prompt.
        
        Args:
            prompt: The input prompt
            model: Model to use (overrides default)
            temperature: Sampling temperature (0-2)
            max_tokens: Maximum tokens to generate
            system_instruction: System instruction for the model
            
        Yields:
            Text chunks as they are generated
        """
        config = types.GenerateContentConfig(
            temperature=temperature,
        )
        
        if max_tokens:
            config.max_output_tokens = max_tokens
        
        if system_instruction:
            config.system_instruction = system_instruction
        
        for chunk in self.client.models.generate_content_stream(
            model=model or self.model,
            contents=prompt,
            config=config,
        ):
            if chunk.text:
                yield chunk.text
    
    def _extract_usage(self, response) -> Optional[dict]:
        """Extract usage information from response."""
        try:
            if hasattr(response, 'usage_metadata') and response.usage_metadata:
                return {
                    "prompt_tokens": getattr(response.usage_metadata, 'prompt_token_count', None),
                    "completion_tokens": getattr(response.usage_metadata, 'candidates_token_count', None),
                    "total_tokens": getattr(response.usage_metadata, 'total_token_count', None),
                }
        except Exception:
            pass
        return None
    
    def close(self):
        """Close the client connection."""
        if self._client is not None:
            # The genai client doesn't have an explicit close method
            # but we can clear the reference
            self._client = None
    
    def __enter__(self) -> "LLMProvider":
        return self
    
    def __exit__(self, *args) -> None:
        self.close()


class EvaluateClient:
    """
    Evaluation client using Vertex AI evals API.
    
    Uses the Vertex AI SDK to run evaluations with built-in metrics.
    Requires Vertex AI authentication (not Gemini API key).
    
    Usage:
        eval_client = EvaluateClient()
        
        # Create evaluation dataframe with prompt and response columns
        import pandas as pd
        eval_df = pd.DataFrame({
            'prompt': ['What is Python?', 'Explain AI'],
            'response': ['Python is a programming language...', 'AI is...'],
            'reference': ['Python is...', 'AI stands for...'],  # optional
        })
        
        # Run evaluation
        result = eval_client.evaluate(
            dataset=eval_df,
            metrics=['exact_match', 'text_quality', 'coherence']
        )
        
        print(result.summary_metrics)
    """
    
    # Available rubric metrics from Vertex AI
    RUBRIC_METRICS = {
        'text_quality': 'TEXT_QUALITY',
        'coherence': 'COHERENCE',
        'fluency': 'FLUENCY',
        'safety': 'SAFETY',
        'groundedness': 'GROUNDEDNESS',
        'general_quality': 'GENERAL_QUALITY',
    }
    
    # Available standard metrics
    STANDARD_METRICS = ['exact_match', 'rouge_l_sum', 'bleu']
    
    def __init__(
        self,
        project_id: str = DEFAULT_PROJECT_ID,
        location: str = DEFAULT_LOCATION,
    ):
        """
        Initialize the evaluation client.
        
        Args:
            project_id: GCP project ID
            location: GCP region (e.g., us-central1)
        """
        self.project_id = project_id
        self.location = location
        self._client = None
    
    @property
    def client(self):
        """Lazy-initialize the Vertex AI client."""
        if self._client is None:
            import vertexai
            self._client = vertexai.Client(
                project=self.project_id,
                location=self.location,
            )
        return self._client
    
    def run_inference(
        self,
        prompts_df: "pd.DataFrame",
        model: str = DEFAULT_MODEL,
    ) -> "pd.DataFrame":
        """
        Run inference on prompts to generate responses.
        
        Args:
            prompts_df: DataFrame with 'prompt' column (and optional 'reference')
            model: Model to use for inference
            
        Returns:
            DataFrame with inference results (includes 'response' column)
        """
        return self.client.evals.run_inference(
            model=model,
            src=prompts_df,
        )
    
    def evaluate(
        self,
        dataset: "pd.DataFrame",
        metrics: List[str] = None,
    ) -> EvalResult:
        """
        Evaluate model responses using Vertex AI metrics.
        
        The dataset should have at minimum:
        - 'prompt': The input prompt
        - 'response': The model's response (generated or provided)
        
        Optional columns:
        - 'reference': Ground truth for comparison metrics
        
        Args:
            dataset: DataFrame with prompt, response (and optionally reference)
            metrics: List of metric names. Options:
                     Standard: 'exact_match', 'rouge_l_sum', 'bleu'
                     Rubric: 'text_quality', 'coherence', 'fluency', 
                             'safety', 'groundedness', 'general_quality'
                     
        Returns:
            EvalResult with summary_metrics and metrics_table
        """
        import vertexai
        from vertexai import types as vtypes
        
        if metrics is None:
            metrics = ['text_quality', 'coherence']
        
        # Convert metric names to Vertex AI format
        metric_objects = []
        for metric_name in metrics:
            metric_lower = metric_name.lower()
            
            if metric_lower in self.RUBRIC_METRICS:
                # Rubric metric
                rubric_name = self.RUBRIC_METRICS[metric_lower]
                metric_obj = getattr(vtypes.RubricMetric, rubric_name)
                metric_objects.append(metric_obj)
            elif metric_lower in self.STANDARD_METRICS:
                # Standard metric
                metric_objects.append(vtypes.Metric(name=metric_lower))
            else:
                # Try as custom metric name
                metric_objects.append(vtypes.Metric(name=metric_name))
        
        # Run evaluation
        result = self.client.evals.evaluate(
            dataset=dataset,
            metrics=metric_objects,
        )
        
        return EvalResult(
            summary_metrics=result.summary_metrics if hasattr(result, 'summary_metrics') else {},
            metrics_table=result.metrics_table if hasattr(result, 'metrics_table') else dataset,
            raw_result=result,
        )
    
    def evaluate_with_inference(
        self,
        prompts_df: "pd.DataFrame",
        model: str = DEFAULT_MODEL,
        metrics: List[str] = None,
    ) -> EvalResult:
        """
        Run inference and evaluation in one call.
        
        Args:
            prompts_df: DataFrame with 'prompt' column (and optional 'reference')
            model: Model to use for inference
            metrics: List of metric names
            
        Returns:
            EvalResult with summary_metrics and metrics_table
        """
        # Run inference first
        inference_results = self.run_inference(prompts_df, model=model)
        
        # Then evaluate
        return self.evaluate(inference_results, metrics=metrics)
    
    def create_evaluation_run(
        self,
        name: str,
        dataset: "pd.DataFrame",
        metrics: List[str] = None,
    ):
        """
        Create a tracked evaluation run in Vertex AI.
        
        Args:
            name: Name for the evaluation run
            dataset: DataFrame with evaluation data
            metrics: List of metric names
            
        Returns:
            Evaluation run object
        """
        import vertexai
        from vertexai import types as vtypes
        
        if metrics is None:
            metrics = ['text_quality']
        
        metric_objects = []
        for metric_name in metrics:
            metric_lower = metric_name.lower()
            if metric_lower in self.RUBRIC_METRICS:
                rubric_name = self.RUBRIC_METRICS[metric_lower]
                metric_obj = getattr(vtypes.RubricMetric, rubric_name)
                metric_objects.append(metric_obj)
            elif metric_lower in self.STANDARD_METRICS:
                metric_objects.append(vtypes.Metric(name=metric_lower))
            else:
                metric_objects.append(vtypes.Metric(name=metric_name))
        
        return self.client.evals.create_evaluation_run(
            name=name,
            dataset=dataset,
            metrics=metric_objects,
        )


# Global default provider instance
_default_provider: Optional[LLMProvider] = None
_default_eval_client: Optional[EvaluateClient] = None


def get_default_provider() -> LLMProvider:
    """Get or create the default LLM provider."""
    global _default_provider
    if _default_provider is None:
        _default_provider = LLMProvider()
    return _default_provider


def get_eval_client() -> EvaluateClient:
    """Get or create the default evaluation client."""
    global _default_eval_client
    if _default_eval_client is None:
        _default_eval_client = EvaluateClient()
    return _default_eval_client


def create_provider(
    project_id: str = DEFAULT_PROJECT_ID,
    location: str = DEFAULT_LOCATION,
    model: str = DEFAULT_MODEL,
    api_key: Optional[str] = None,
    use_vertexai: Optional[bool] = None,
) -> LLMProvider:
    """
    Create a new LLM provider instance.
    
    Args:
        project_id: GCP project ID (for Vertex AI)
        location: GCP region
        model: Model name
        api_key: Gemini API key (if not using Vertex AI)
        use_vertexai: Force Vertex AI (True) or Gemini API (False)
        
    Returns:
        LLMProvider instance
    """
    return LLMProvider(
        project_id=project_id,
        location=location,
        model=model,
        api_key=api_key,
        use_vertexai=use_vertexai,
    )


def create_eval_client(
    project_id: str = DEFAULT_PROJECT_ID,
    location: str = DEFAULT_LOCATION,
) -> EvaluateClient:
    """
    Create a new evaluation client instance.
    
    Args:
        project_id: GCP project ID
        location: GCP region
        
    Returns:
        EvaluateClient instance
    """
    return EvaluateClient(
        project_id=project_id,
        location=location,
    )
