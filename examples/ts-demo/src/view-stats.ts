/**
 * Demo: View run statistics
 *
 * Shows how to:
 * - Query the database for observability data
 * - Analyze runs by prompt and label
 * - View aggregate metrics
 */

import Database from 'better-sqlite3';

const DB_PATH = '.promptops/prompts.db';

interface RunStats {
  prompt_name: string;
  label_used: string;
  version_int: number;
  run_count: number;
  avg_latency: number;
  total_tokens_in: number;
  total_tokens_out: number;
}

interface RecentRun {
  id: string;
  prompt_name: string;
  version_int: number;
  label_used: string;
  latency_ms: number;
  status: string;
  started_at: string;
}

async function main() {
  console.log('\n📊 Run Statistics\n');
  console.log('='.repeat(60));

  const db = new Database(DB_PATH, { readonly: true });

  try {
    // Overall stats
    console.log('\n📈 Database Overview:');
    const overview = db
      .prepare(
        `
      SELECT
        (SELECT COUNT(*) FROM prompts) as prompts,
        (SELECT COUNT(*) FROM prompt_versions) as versions,
        (SELECT COUNT(*) FROM prompt_labels) as labels,
        (SELECT COUNT(*) FROM runs) as runs
    `
      )
      .get() as { prompts: number; versions: number; labels: number; runs: number };

    console.log(`   Prompts: ${overview.prompts}`);
    console.log(`   Versions: ${overview.versions}`);
    console.log(`   Labels: ${overview.labels}`);
    console.log(`   Runs: ${overview.runs}`);

    // Stats by prompt and label
    console.log('\n📋 Runs by Prompt & Label:');
    console.log('─'.repeat(60));

    const stats = db
      .prepare(
        `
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
    `
      )
      .all() as RunStats[];

    if (stats.length === 0) {
      console.log('   No runs recorded yet. Run the demos first!');
    } else {
      console.log(
        '   ' +
          'Prompt'.padEnd(15) +
          'Label'.padEnd(12) +
          'Ver'.padEnd(5) +
          'Runs'.padEnd(8) +
          'Avg Latency'
      );
      console.log('   ' + '-'.repeat(50));
      stats.forEach((s) => {
        console.log(
          '   ' +
            s.prompt_name.padEnd(15) +
            (s.label_used || 'N/A').padEnd(12) +
            `v${s.version_int}`.padEnd(5) +
            String(s.run_count).padEnd(8) +
            `${s.avg_latency?.toFixed(1) || '0'}ms`
        );
      });
    }

    // Recent runs
    console.log('\n🕐 Recent Runs (last 10):');
    console.log('─'.repeat(60));

    const recent = db
      .prepare(
        `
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
    `
      )
      .all() as RecentRun[];

    if (recent.length === 0) {
      console.log('   No runs yet.');
    } else {
      recent.forEach((r) => {
        const status = r.status === 'ok' ? '✅' : '❌';
        const time = r.started_at.split('T')[1]?.substring(0, 8) || r.started_at;
        console.log(
          `   ${status} ${r.prompt_name} v${r.version_int} [${r.label_used || 'N/A'}] - ${r.latency_ms || 0}ms @ ${time}`
        );
      });
    }

    // Label distribution
    console.log('\n🏷️  Current Labels:');
    console.log('─'.repeat(60));

    const labels = db
      .prepare(
        `
      SELECT
        p.name as prompt_name,
        pl.label,
        pv.version_int
      FROM prompt_labels pl
      JOIN prompts p ON p.id = pl.prompt_id
      JOIN prompt_versions pv ON pv.id = pl.prompt_version_id
      ORDER BY p.name, pl.label
    `
      )
      .all() as { prompt_name: string; label: string; version_int: number }[];

    labels.forEach((l) => {
      console.log(`   ${l.prompt_name}:${l.label} → v${l.version_int}`);
    });

    console.log('\n' + '='.repeat(60));
    console.log('💡 Tip: Run more demos to generate more data!');
  } finally {
    db.close();
  }
}

main().catch(console.error);
