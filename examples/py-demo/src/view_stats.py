#!/usr/bin/env python3
"""
Demo: View run statistics

Shows how to:
- Query the database for observability data
- Analyze runs by prompt and label
- View aggregate metrics
"""

import sqlite3

DB_PATH = ".promptops/prompts.db"


def main() -> None:
    """View run statistics."""
    print("\n📊 Run Statistics\n")
    print("=" * 60)

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row

    try:
        # Overall stats
        print("\n📈 Database Overview:")
        cursor = conn.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM prompts) as prompts,
                (SELECT COUNT(*) FROM prompt_versions) as versions,
                (SELECT COUNT(*) FROM prompt_labels) as labels,
                (SELECT COUNT(*) FROM runs) as runs
            """
        )
        overview = cursor.fetchone()
        print(f"   Prompts: {overview['prompts']}")
        print(f"   Versions: {overview['versions']}")
        print(f"   Labels: {overview['labels']}")
        print(f"   Runs: {overview['runs']}")

        # Stats by prompt and label
        print("\n📋 Runs by Prompt & Label:")
        print("─" * 60)

        cursor = conn.execute(
            """
            SELECT
                p.name as prompt_name,
                r.label_used,
                pv.version_int,
                COUNT(*) as run_count,
                AVG(r.latency_ms) as avg_latency,
                SUM(r.tokens_in) as total_tokens_in,
                SUM(r.tokens_out) as total_tokens_out
            FROM runs r
            JOIN prompt_versions pv ON pv.id = r.prompt_version_id
            JOIN prompts p ON p.id = pv.prompt_id
            GROUP BY p.name, r.label_used, pv.version_int
            ORDER BY p.name, r.label_used
            """
        )
        stats = cursor.fetchall()

        if not stats:
            print("   No runs recorded yet. Run the demos first!")
        else:
            header = f"   {'Prompt':<15}{'Label':<12}{'Ver':<5}{'Runs':<8}Avg Latency"
            print(header)
            print("   " + "-" * 50)
            for s in stats:
                label = s["label_used"] or "N/A"
                avg_lat = f"{s['avg_latency']:.1f}ms" if s["avg_latency"] else "0ms"
                print(
                    f"   {s['prompt_name']:<15}{label:<12}v{s['version_int']:<4}{s['run_count']:<8}{avg_lat}"
                )

        # Recent runs
        print("\n🕐 Recent Runs (last 10):")
        print("─" * 60)

        cursor = conn.execute(
            """
            SELECT
                r.id,
                p.name as prompt_name,
                pv.version_int,
                r.label_used,
                r.latency_ms,
                r.status,
                r.started_at
            FROM runs r
            JOIN prompt_versions pv ON pv.id = r.prompt_version_id
            JOIN prompts p ON p.id = pv.prompt_id
            ORDER BY r.started_at DESC
            LIMIT 10
            """
        )
        recent = cursor.fetchall()

        if not recent:
            print("   No runs yet.")
        else:
            for r in recent:
                status = "✅" if r["status"] == "ok" else "❌"
                time_str = r["started_at"]
                if "T" in time_str:
                    time_str = time_str.split("T")[1][:8]
                label = r["label_used"] or "N/A"
                latency = r["latency_ms"] or 0
                print(
                    f"   {status} {r['prompt_name']} v{r['version_int']} [{label}] - {latency}ms @ {time_str}"
                )

        # Label distribution
        print("\n🏷️  Current Labels:")
        print("─" * 60)

        cursor = conn.execute(
            """
            SELECT
                p.name as prompt_name,
                pl.label,
                pv.version_int
            FROM prompt_labels pl
            JOIN prompts p ON p.id = pl.prompt_id
            JOIN prompt_versions pv ON pv.id = pl.prompt_version_id
            ORDER BY p.name, pl.label
            """
        )
        labels = cursor.fetchall()

        for label in labels:
            print(f"   {label['prompt_name']}:{label['label']} → v{label['version_int']}")

        print("\n" + "=" * 60)
        print("💡 Tip: Run more demos to generate more data!")

    finally:
        conn.close()


if __name__ == "__main__":
    main()
