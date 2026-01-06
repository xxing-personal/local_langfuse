import * as vscode from 'vscode';
import { DatabaseService } from './database';

export interface PromptStats {
    runCount: number;
    avgLatency: number;
    p95Latency: number;
    errorRate: number;
    lastRunStatus: 'ok' | 'error';
    lastRunTime: string;
}

export class StatsService {
    private cache = new Map<string, PromptStats>();
    private _onDidChange = new vscode.EventEmitter<void>();
    readonly onDidChange = this._onDidChange.event;

    constructor(private readonly dbService: DatabaseService) {
        // Listen for DB changes to invalidate/refresh cache
        dbService.onDidChange(() => {
            this.refresh();
        });
    }

    getPromptStats(promptName: string): PromptStats | undefined {
        // If not in cache, try to fetch (synchronously if possible, or trigger async update)
        // For hovers, we prefer synchronous return of cached data.
        return this.cache.get(promptName);
    }

    async refresh() {
        if (!this.dbService.isConnected) return;

        try {
            // Fetch stats for all prompts at once to minimize queries
            const db = this.dbService.getDatabase();
            if (!db) return;

            const rows = db.prepare(`
        SELECT 
          prompt_name,
          COUNT(*) as runCount,
          AVG(latency_ms) as avgLatency,
          SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) as errorCount,
          MAX(started_at) as lastRunTime
        FROM runs
        GROUP BY prompt_name
      `).all() as any[];

            this.cache.clear();

            for (const row of rows) {
                // Calculate P95 (requires separate query or complex SQL, simpler to approximate or skip for now)
                // For MVP, we'll skip P95 to keep it fast, or add it later.

                // Get last run status
                const lastRun = db.prepare(`
            SELECT status FROM runs WHERE prompt_name = ? ORDER BY started_at DESC LIMIT 1
        `).get(row.prompt_name) as { status: string };

                this.cache.set(row.prompt_name, {
                    runCount: row.runCount,
                    avgLatency: Math.round(row.avgLatency || 0),
                    p95Latency: 0, // Placeholder
                    errorRate: row.runCount > 0 ? row.errorCount / row.runCount : 0,
                    lastRunStatus: (lastRun?.status as 'ok' | 'error') || 'ok',
                    lastRunTime: row.lastRunTime
                });
            }

            this._onDidChange.fire();
        } catch (e) {
            console.error('Failed to refresh stats', e);
        }
    }

    getVariableSamples(promptName: string, variable: string): string[] {
        if (!this.dbService.isConnected) return [];

        try {
            const db = this.dbService.getDatabase();
            if (!db) return [];

            const rows = db.prepare(`
            SELECT input_json 
            FROM runs 
            WHERE prompt_name = ? 
            ORDER BY started_at DESC 
            LIMIT 5
        `).all(promptName) as { input_json: string }[];

            const samples = new Set<string>();
            for (const row of rows) {
                try {
                    const inputs = JSON.parse(row.input_json);
                    if (inputs && inputs[variable] !== undefined) {
                        const val = inputs[variable];
                        samples.add(typeof val === 'string' ? val : JSON.stringify(val));
                    }
                } catch { }
            }
            return Array.from(samples).slice(0, 3);
        } catch {
            return [];
        }
    }
}
