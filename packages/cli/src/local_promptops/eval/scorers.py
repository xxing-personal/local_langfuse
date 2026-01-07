"""Evaluation scorers."""

import re
from typing import Protocol, Optional
from ..llm import create_provider
from ..llm.provider import Message


class Scorer(Protocol):
    def __call__(self, output: str, **kwargs) -> float:
        ...


def score_exact_match(output: str, expected: str = "", **kwargs) -> float:
    """Score 1.0 if output exactly matches expected (after stripping whitespace)."""
    return 1.0 if output.strip() == expected.strip() else 0.0


def score_contains(output: str, value: str = "", **kwargs) -> float:
    """Score 1.0 if output contains the specified value."""
    return 1.0 if value in output else 0.0


def score_regex(output: str, pattern: str = "", **kwargs) -> float:
    """Score 1.0 if output matches the regex pattern."""
    return 1.0 if re.search(pattern, output) else 0.0


def score_llm_judge(
    output: str,
    *,
    criteria: str = "",
    expected: str = "",
    model: Optional[str] = None,
    temperature: float = 0.0,
    **kwargs,
) -> float:
    """
    Use LLM as a judge to score the output.
    
    Args:
        output: The model output to evaluate
        criteria: Evaluation criteria/rubric
        expected: Expected output (optional reference)
        model: Model to use for judging
        temperature: Temperature for judge (default 0 for consistency)
        
    Returns:
        Score between 0.0 and 1.0
    """
    provider = create_provider()
    
    # Build the judge prompt
    judge_prompt = f"""You are an expert evaluator. Score the following output based on the given criteria.

CRITERIA:
{criteria}

OUTPUT TO EVALUATE:
{output}
"""
    
    if expected:
        judge_prompt += f"""
REFERENCE/EXPECTED OUTPUT:
{expected}
"""
    
    judge_prompt += """
Provide your evaluation in the following format:
REASONING: <your reasoning>
SCORE: <a number between 0 and 1, where 0 is completely wrong and 1 is perfect>

Only output the REASONING and SCORE, nothing else."""

    response = provider.generate(
        judge_prompt,
        model=model,
        temperature=temperature,
        system_instruction="You are a precise evaluator. Always provide a numerical score between 0 and 1.",
    )
    
    # Parse the score from response
    text = response.text
    try:
        # Look for "SCORE: X.X" pattern
        match = re.search(r"SCORE:\s*([\d.]+)", text, re.IGNORECASE)
        if match:
            score = float(match.group(1))
            return max(0.0, min(1.0, score))  # Clamp to [0, 1]
    except (ValueError, AttributeError):
        pass
    
    # Fallback: try to find any number between 0 and 1
    try:
        numbers = re.findall(r"(?:^|[^\d.])(\d+\.?\d*)", text)
        for num_str in numbers:
            num = float(num_str)
            if 0 <= num <= 1:
                return num
    except ValueError:
        pass
    
    # Default to 0.5 if we can't parse
    return 0.5


def score_semantic_similarity(
    output: str,
    expected: str = "",
    **kwargs,
) -> float:
    """
    Use LLM to judge semantic similarity between output and expected.
    
    Args:
        output: The model output
        expected: The expected output
        
    Returns:
        Similarity score between 0.0 and 1.0
    """
    return score_llm_judge(
        output,
        criteria="How semantically similar is the output to the expected output? Consider meaning, not exact wording.",
        expected=expected,
        **kwargs,
    )


def get_scorer(type: str) -> Scorer:
    """Get a scorer function by type name."""
    scorers = {
        "exact_match": score_exact_match,
        "contains": score_contains,
        "regex": score_regex,
        "llm_judge": score_llm_judge,
        "semantic_similarity": score_semantic_similarity,
    }
    if type not in scorers:
        raise ValueError(f"Unknown scorer: {type}. Available: {list(scorers.keys())}")
    return scorers[type]

