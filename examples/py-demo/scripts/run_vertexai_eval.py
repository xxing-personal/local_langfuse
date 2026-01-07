#!/usr/bin/env python3
"""
Example: Running Vertex AI Native Evaluation

This script demonstrates how to use the EvaluateClient for evaluating
pre-generated LLM responses using Vertex AI's built-in metrics.

Prerequisites:
1. Install: pip install local-promptops
2. Authenticate: gcloud auth application-default login

Usage:
    python scripts/run_vertexai_eval.py
"""

import pandas as pd
from local_promptops.llm import EvaluateClient, create_eval_client


def main():
    print("=" * 60)
    print("Vertex AI Native Evaluation Example")
    print("=" * 60)
    
    # Create evaluation client
    # Uses Vertex AI (requires gcloud authentication)
    eval_client = create_eval_client()
    
    # Prepare evaluation dataset
    # Must have 'prompt' and 'response' columns
    # 'reference' is optional but needed for comparison metrics
    eval_df = pd.DataFrame({
        'prompt': [
            'What is Python?',
            'Explain machine learning in simple terms.',
            'What is the capital of France?',
            'Write a haiku about coding.',
        ],
        'response': [
            'Python is a high-level programming language known for its readability.',
            'Machine learning is AI that learns patterns from data.',
            'The capital of France is Paris.',
            'Code flows like water\nBugs appear then disappear\nProgram springs to life',
        ],
        'reference': [
            'Python is a popular programming language.',
            'Machine learning is a subset of AI.',
            'Paris',
            'A haiku about programming.',
        ],
    })
    
    print("\n📊 Evaluation Dataset:")
    print(eval_df.to_string(index=False))
    
    # Run evaluation with Vertex AI metrics
    print("\n🔄 Running Vertex AI evaluation...")
    print("   Metrics: text_quality, coherence, fluency")
    
    try:
        result = eval_client.evaluate(
            dataset=eval_df,
            metrics=['text_quality', 'coherence', 'fluency'],
        )
        
        print("\n✅ Evaluation Complete!")
        print("\n📈 Summary Metrics:")
        for metric, value in result.summary_metrics.items():
            print(f"   {metric}: {value}")
        
        print("\n📋 Detailed Results:")
        print(result.metrics_table.to_string())
        
    except Exception as e:
        print(f"\n❌ Error: {e}")
        print("\nMake sure you have:")
        print("  1. Authenticated: gcloud auth application-default login")
        print("  2. Set project: gcloud config set project YOUR_PROJECT_ID")
        print("  3. Enabled Vertex AI API in your GCP project")


def run_inference_and_eval():
    """Example: Run inference then evaluate."""
    print("\n" + "=" * 60)
    print("Inference + Evaluation Example")
    print("=" * 60)
    
    eval_client = create_eval_client()
    
    # Just prompts - no responses yet
    prompts_df = pd.DataFrame({
        'prompt': [
            'What is the difference between Python and JavaScript?',
            'Explain what an API is to a 5-year-old.',
        ],
        'reference': [
            'Python is a general-purpose language, JavaScript is primarily for web.',
            'An API is like a waiter that takes orders between apps.',
        ],
    })
    
    print("\n📝 Prompts to evaluate:")
    for _, row in prompts_df.iterrows():
        print(f"   • {row['prompt'][:50]}...")
    
    print("\n🤖 Running inference with Gemini...")
    print("🔄 Then evaluating responses...")
    
    try:
        result = eval_client.evaluate_with_inference(
            prompts_df,
            model='gemini-2.5-flash',
            metrics=['text_quality', 'coherence'],
        )
        
        print("\n✅ Complete!")
        print("\n📈 Summary:")
        for metric, value in result.summary_metrics.items():
            print(f"   {metric}: {value}")
            
    except Exception as e:
        print(f"\n❌ Error: {e}")


if __name__ == "__main__":
    main()
    # Uncomment to also run inference + evaluation:
    # run_inference_and_eval()

