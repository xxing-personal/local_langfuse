"""Evaluation runner."""

import yaml
import json
import sqlite3
import time
import pandas as pd
from typing import Iterator, Dict, Any, Optional, List
from ..core.manager import PromptManager
from ..core.types import Message
from ..llm import LLMProvider, EvaluateClient, create_provider, create_eval_client
from ..llm.provider import Message as LLMMessage
from .scorers import get_scorer


def read_jsonl(path: str) -> Iterator[Dict[str, Any]]:
    """Read JSONL file line by line."""
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                yield json.loads(line)


def read_blob_jsonl(blob: bytes) -> Iterator[Dict[str, Any]]:
    """Read JSONL from blob content."""
    content = blob.decode("utf-8")
    for line in content.split("\n"):
        if line.strip():
            yield json.loads(line)


class EvalRunner:
    """
    Evaluation runner that executes prompts against datasets using LLM.
    
    Supports two modes:
    1. Standard mode (label != 'eval'): 
       - Runs each prompt through LLM
       - Scores responses with custom scorers
       
    2. Vertex AI eval mode (label == 'eval'):
       - Uses Vertex AI's built-in evaluation metrics
       - Dataset must have 'prompt' and 'response' columns
       - Skips LLM generation, only runs evaluation
    
    Supports:
    - Text and chat prompts
    - Path-based and blob-based datasets
    - Multiple scorers (exact_match, contains, regex, llm_judge)
    - Vertex AI native metrics (text_quality, coherence, fluency, etc.)
    - Run tracking and observability
    """
    
    def __init__(
        self,
        db_path: str,
        llm_provider: Optional[LLMProvider] = None,
        eval_client: Optional[EvaluateClient] = None,
    ):
        """
        Initialize the eval runner.
        
        Args:
            db_path: Path to SQLite database
            llm_provider: LLM provider instance (creates default if not provided)
            eval_client: Vertex AI eval client (creates default if not provided)
        """
        self.db_path = db_path
        self.manager = PromptManager(db_path)
        self.llm = llm_provider or create_provider()
        self._eval_client: Optional[EvaluateClient] = eval_client

    @property
    def eval_client(self) -> EvaluateClient:
        """Lazy-initialize the eval client."""
        if self._eval_client is None:
            self._eval_client = create_eval_client()
        return self._eval_client

    def run(
        self,
        spec_path: str,
        *,
        model: Optional[str] = None,
        dry_run: bool = False,
    ) -> str:
        """
        Run an evaluation from a spec file.
        
        Args:
            spec_path: Path to YAML eval spec file
            model: Override model from spec
            dry_run: If True, don't save results to database
            
        Returns:
            Run ID
        """
        with open(spec_path, "r") as f:
            spec = yaml.safe_load(f)

        return self.run_spec(spec, model=model, dry_run=dry_run)
    
    def run_spec(
        self,
        spec: Dict[str, Any],
        *,
        model: Optional[str] = None,
        dry_run: bool = False,
    ) -> str:
        """
        Run an evaluation from a spec dict.
        
        If the prompt label is 'eval', uses Vertex AI's native evaluation.
        Otherwise, runs the standard flow with LLM generation and custom scorers.
        
        Args:
            spec: Eval spec dictionary
            model: Override model from spec
            dry_run: If True, don't save results to database
            
        Returns:
            Run ID
        """
        label = spec.get("label", "production")
        
        # Check if using Vertex AI native eval mode
        if label == "eval":
            return self._run_vertexai_eval(spec, model=model, dry_run=dry_run)
        else:
            return self._run_standard_eval(spec, model=model, dry_run=dry_run)
    
    def _run_vertexai_eval(
        self,
        spec: Dict[str, Any],
        *,
        model: Optional[str] = None,
        dry_run: bool = False,
    ) -> str:
        """
        Run evaluation using Vertex AI's native evaluation API.
        
        The dataset should have 'prompt' and 'response' columns.
        This mode skips LLM generation and only runs evaluation metrics.
        
        Args:
            spec: Eval spec dictionary
            model: Model used to generate responses (for tracking)
            dry_run: If True, don't save results
            
        Returns:
            Run ID
        """
        prompt_name = spec["prompt"]
        dataset_name = spec["dataset"]
        model_name = model or spec.get("model", self.llm.model)
        
        # Get Vertex AI metrics from spec
        vertexai_metrics = spec.get("vertexai_metrics", ["text_quality", "coherence"])
        
        # Get dataset
        with sqlite3.connect(self.db_path) as conn:
            conn.row_factory = sqlite3.Row
            dataset_row = conn.execute(
                "SELECT * FROM datasets WHERE name = ?", (dataset_name,)
            ).fetchone()
            
            if not dataset_row:
                raise ValueError(f"Dataset '{dataset_name}' not found")
            
            # Create eval run record
            if not dry_run:
                cursor = conn.execute(
                    """
                    INSERT INTO eval_runs (
                        eval_spec_id, dataset_id, prompt_ref_type, prompt_ref_value,
                        prompt_name, model_config_json, status, started_at
                    ) VALUES (?, ?, 'label', 'eval', ?, ?, 'running', datetime('now'))
                    RETURNING id
                    """,
                    (
                        "spec",
                        dataset_row["id"],
                        prompt_name,
                        json.dumps({"model": model_name, "vertexai_metrics": vertexai_metrics}),
                    )
                )
                run_id = cursor.fetchone()["id"]
                conn.commit()
            else:
                run_id = "dry-run"
            
            # Get dataset content
            storage_kind = dataset_row["storage_kind"]
            dataset_path = dataset_row["path"]
            dataset_blob = dataset_row["blob"]
        
        try:
            # Read dataset and convert to DataFrame
            if storage_kind == "path" and dataset_path:
                rows = list(read_jsonl(dataset_path))
            elif storage_kind == "blob" and dataset_blob:
                rows = list(read_blob_jsonl(dataset_blob))
            else:
                raise ValueError("Dataset has no content")
            
            # Build evaluation DataFrame
            # Expected columns: prompt, response, reference (optional)
            eval_data = []
            for row in rows:
                eval_row = {
                    "prompt": row.get("prompt", row.get("input", {}).get("prompt", "")),
                    "response": row.get("response", row.get("output", "")),
                }
                if "reference" in row or "expected" in row:
                    eval_row["reference"] = row.get("reference", row.get("expected", {}).get("output", ""))
                eval_data.append(eval_row)
            
            eval_df = pd.DataFrame(eval_data)
            
            if eval_df.empty or "prompt" not in eval_df.columns:
                raise ValueError("Dataset must have 'prompt' column for Vertex AI eval")
            
            if "response" not in eval_df.columns:
                raise ValueError("Dataset must have 'response' column for Vertex AI eval (label='eval' skips LLM generation)")
            
            # Run Vertex AI evaluation
            eval_result = self.eval_client.evaluate(
                dataset=eval_df,
                metrics=vertexai_metrics,
            )
            
            # Build summary
            summary = {
                "total_rows": len(rows),
                "mode": "vertexai_eval",
                "metrics": vertexai_metrics,
                "summary_metrics": eval_result.summary_metrics,
            }
            
            # Update run status
            if not dry_run:
                with sqlite3.connect(self.db_path) as conn:
                    conn.execute(
                        """
                        UPDATE eval_runs 
                        SET status = 'done', finished_at = datetime('now'), summary_json = ?
                        WHERE id = ?
                        """,
                        (json.dumps(summary), run_id)
                    )
                    conn.commit()
            
            return run_id
            
        except Exception as e:
            if not dry_run:
                with sqlite3.connect(self.db_path) as conn:
                    conn.execute(
                        "UPDATE eval_runs SET status = 'failed' WHERE id = ?",
                        (run_id,)
                    )
                    conn.commit()
            raise e
    
    def _run_standard_eval(
        self,
        spec: Dict[str, Any],
        *,
        model: Optional[str] = None,
        dry_run: bool = False,
    ) -> str:
        """
        Run standard evaluation with LLM generation and custom scorers.
        
        Args:
            spec: Eval spec dictionary
            model: Override model from spec
            dry_run: If True, don't save results to database
            
        Returns:
            Run ID
        """
        prompt_name = spec["prompt"]
        label = spec.get("label", "production")
        dataset_name = spec["dataset"]
        model_name = model or spec.get("model", self.llm.model)
        temperature = spec.get("temperature", 0.7)

        # Get prompt
        prompt = self.manager.get_prompt(prompt_name, label=label)

        # Get dataset
        with sqlite3.connect(self.db_path) as conn:
            conn.row_factory = sqlite3.Row
            dataset_row = conn.execute(
                "SELECT * FROM datasets WHERE name = ?", (dataset_name,)
            ).fetchone()
            
            if not dataset_row:
                raise ValueError(f"Dataset '{dataset_name}' not found")

            # Create eval run record
            if not dry_run:
                cursor = conn.execute(
                    """
                    INSERT INTO eval_runs (
                        eval_spec_id, dataset_id, prompt_ref_type, prompt_ref_value,
                        prompt_name, prompt_version_id, model_config_json, status, started_at
                    ) VALUES (?, ?, 'label', ?, ?, ?, ?, 'running', datetime('now'))
                    RETURNING id
                    """,
                    (
                        "spec",
                        dataset_row["id"],
                        label,
                        prompt_name,
                        prompt.version_id,
                        json.dumps({"model": model_name, "temperature": temperature}),
                    )
                )
                run_id = cursor.fetchone()["id"]
                conn.commit()
            else:
                run_id = "dry-run"

            # Get dataset content
            storage_kind = dataset_row["storage_kind"]
            dataset_path = dataset_row["path"]
            dataset_blob = dataset_row["blob"]

        # Run evaluation
        try:
            results = []
            total_tokens = 0
            total_latency = 0
            
            # Read dataset
            if storage_kind == "path" and dataset_path:
                rows = list(read_jsonl(dataset_path))
            elif storage_kind == "blob" and dataset_blob:
                rows = list(read_blob_jsonl(dataset_blob))
            else:
                raise ValueError("Dataset has no content")

            for row_index, row in enumerate(rows):
                # Get input variables
                input_vars = row.get("input", row)
                expected = row.get("expected", {})
                
                # Compile prompt with variables
                compiled = self.manager.compile(prompt, input_vars)
                
                # Call LLM
                start_time = time.time()
                
                if prompt.type == "chat":
                    # Chat prompt - compiled is a list of messages
                    messages = [
                        LLMMessage(role=m["role"], content=m["content"])
                        for m in compiled
                    ]
                    response = self.llm.chat(
                        messages,
                        model=model_name,
                        temperature=temperature,
                    )
                else:
                    # Text prompt - compiled is a string
                    response = self.llm.generate(
                        str(compiled),
                        model=model_name,
                        temperature=temperature,
                    )
                
                latency_ms = int((time.time() - start_time) * 1000)
                output = response.text
                
                # Track usage
                total_latency += latency_ms
                if response.usage:
                    total_tokens += response.usage.get("total_tokens", 0)
                
                # Run scorers
                scores = {}
                for scorer_spec in spec.get("scorers", []):
                    scorer_type = scorer_spec["type"]
                    scorer_func = get_scorer(scorer_type)
                    
                    # Pass expected value if needed
                    scorer_args = dict(scorer_spec)
                    if "expected_field" in scorer_args:
                        field = scorer_args.pop("expected_field")
                        scorer_args["expected"] = expected.get(field, "")
                    
                    score_value = scorer_func(output, **scorer_args)
                    scores[scorer_type] = {
                        "score": score_value,
                        "passed": score_value >= scorer_spec.get("threshold", 0.5),
                    }
                
                # Save result
                result = {
                    "row_index": row_index,
                    "input": input_vars,
                    "output": output,
                    "expected": expected,
                    "scores": scores,
                    "latency_ms": latency_ms,
                    "usage": response.usage,
                }
                results.append(result)
                
                if not dry_run:
                    with sqlite3.connect(self.db_path) as conn:
                        conn.execute(
                            """
                            INSERT INTO eval_item_results (
                                eval_run_id, row_index, input_json, output_json,
                                expected_json, scores_json, usage_json
                            ) VALUES (?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                run_id,
                                row_index,
                                json.dumps(input_vars),
                                json.dumps(output),
                                json.dumps(expected),
                                json.dumps(scores),
                                json.dumps(response.usage) if response.usage else None,
                            )
                        )
                        conn.commit()

            # Calculate summary
            summary = self._calculate_summary(results, spec.get("scorers", []))
            summary["total_tokens"] = total_tokens
            summary["total_latency_ms"] = total_latency
            summary["avg_latency_ms"] = total_latency // len(results) if results else 0

            # Update run status
            if not dry_run:
                with sqlite3.connect(self.db_path) as conn:
                    conn.execute(
                        """
                        UPDATE eval_runs 
                        SET status = 'done', finished_at = datetime('now'), summary_json = ?
                        WHERE id = ?
                        """,
                        (json.dumps(summary), run_id)
                    )
                    conn.commit()

            return run_id

        except Exception as e:
            if not dry_run:
                with sqlite3.connect(self.db_path) as conn:
                    conn.execute(
                        "UPDATE eval_runs SET status = 'failed' WHERE id = ?",
                        (run_id,)
                    )
                    conn.commit()
            raise e
    
    def _calculate_summary(
        self,
        results: List[Dict[str, Any]],
        scorers: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Calculate summary statistics from results."""
        summary: Dict[str, Any] = {
            "total_rows": len(results),
            "scores": {},
        }
        
        for scorer in scorers:
            scorer_type = scorer["type"]
            passed = sum(
                1 for r in results
                if r["scores"].get(scorer_type, {}).get("passed", False)
            )
            total_score = sum(
                r["scores"].get(scorer_type, {}).get("score", 0)
                for r in results
            )
            
            summary["scores"][scorer_type] = {
                "passRate": passed / len(results) if results else 0,
                "avgScore": total_score / len(results) if results else 0,
                "passed": passed,
                "failed": len(results) - passed,
            }
        
        return summary
