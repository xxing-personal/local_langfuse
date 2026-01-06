import Database from 'better-sqlite3';
import { generateId } from '../connection.js';

export interface EvalSpec {
  id: string;
  name: string;
  specYaml: string;
  createdAt: string;
  updatedAt: string;
}

export interface EvalRun {
  id: string;
  evalSpecId: string;
  datasetId: string;
  promptRefType: 'label' | 'version';
  promptRefValue: string;
  promptName: string | null;
  promptVersionId: string | null;
  modelConfigJson: string | null;
  runMetadataJson: string | null;
  status: 'queued' | 'running' | 'done' | 'failed';
  startedAt: string | null;
  finishedAt: string | null;
  summaryJson: string | null;
  createdAt: string;
}

export interface EvalItemResult {
  id: string;
  evalRunId: string;
  rowIndex: number;
  inputJson: string;
  outputJson: string | null;
  expectedJson: string | null;
  scoresJson: string | null;
  errorText: string | null;
  usageJson: string | null;
}

export interface CreateEvalSpecParams {
  name: string;
  specYaml: string;
}

export interface CreateEvalRunParams {
  evalSpecId: string;
  datasetId: string;
  promptRefType: 'label' | 'version';
  promptRefValue: string;
  promptName?: string;
  promptVersionId?: string;
  modelConfigJson?: string;
  runMetadataJson?: string;
}

export interface CreateEvalItemResultParams {
  evalRunId: string;
  rowIndex: number;
  inputJson: string;
  outputJson?: string;
  expectedJson?: string;
  scoresJson?: string;
  errorText?: string;
  usageJson?: string;
}

export class EvalQueries {
  constructor(private db: Database.Database) {}

  // ========== Eval Specs ==========

  /**
   * Creates a new eval spec.
   */
  createSpec(params: CreateEvalSpecParams): string {
    const id = generateId();

    this.db.prepare(`
      INSERT INTO eval_specs (id, name, spec_yaml)
      VALUES (?, ?, ?)
    `).run(id, params.name, params.specYaml);

    return id;
  }

  /**
   * Gets an eval spec by name.
   */
  getSpecByName(name: string): EvalSpec | null {
    const row = this.db.prepare(`
      SELECT id, name, spec_yaml, created_at, updated_at
      FROM eval_specs WHERE name = ?
    `).get(name) as {
      id: string;
      name: string;
      spec_yaml: string;
      created_at: string;
      updated_at: string;
    } | undefined;

    if (!row) return null;

    return {
      id: row.id,
      name: row.name,
      specYaml: row.spec_yaml,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * Gets an eval spec by ID.
   */
  getSpecById(id: string): EvalSpec | null {
    const row = this.db.prepare(`
      SELECT id, name, spec_yaml, created_at, updated_at
      FROM eval_specs WHERE id = ?
    `).get(id) as {
      id: string;
      name: string;
      spec_yaml: string;
      created_at: string;
      updated_at: string;
    } | undefined;

    if (!row) return null;

    return {
      id: row.id,
      name: row.name,
      specYaml: row.spec_yaml,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * Updates an eval spec.
   */
  updateSpec(id: string, specYaml: string): void {
    this.db.prepare(`
      UPDATE eval_specs
      SET spec_yaml = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(specYaml, id);
  }

  /**
   * Deletes an eval spec and all associated runs and results.
   */
  deleteSpec(id: string): void {
    // Cascade delete: results → runs → spec (FK constraints handle this, but explicit for clarity)
    this.db.prepare(`
      DELETE FROM eval_item_results
      WHERE eval_run_id IN (SELECT id FROM eval_runs WHERE eval_spec_id = ?)
    `).run(id);

    this.db.prepare(`
      DELETE FROM eval_runs WHERE eval_spec_id = ?
    `).run(id);

    this.db.prepare(`
      DELETE FROM eval_specs WHERE id = ?
    `).run(id);
  }

  /**
   * Lists all eval specs.
   */
  listSpecs(): EvalSpec[] {
    const rows = this.db.prepare(`
      SELECT id, name, spec_yaml, created_at, updated_at
      FROM eval_specs ORDER BY name
    `).all() as Array<{
      id: string;
      name: string;
      spec_yaml: string;
      created_at: string;
      updated_at: string;
    }>;

    return rows.map(row => ({
      id: row.id,
      name: row.name,
      specYaml: row.spec_yaml,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  // ========== Eval Runs ==========

  /**
   * Creates a new eval run.
   */
  createRun(params: CreateEvalRunParams): string {
    const id = generateId();

    this.db.prepare(`
      INSERT INTO eval_runs (
        id, eval_spec_id, dataset_id, prompt_ref_type, prompt_ref_value,
        prompt_name, prompt_version_id, model_config_json, run_metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      params.evalSpecId,
      params.datasetId,
      params.promptRefType,
      params.promptRefValue,
      params.promptName ?? null,
      params.promptVersionId ?? null,
      params.modelConfigJson ?? null,
      params.runMetadataJson ?? null
    );

    return id;
  }

  /**
   * Gets an eval run by ID.
   */
  getRun(id: string): EvalRun | null {
    const row = this.db.prepare(`
      SELECT id, eval_spec_id, dataset_id, prompt_ref_type, prompt_ref_value,
             prompt_name, prompt_version_id, model_config_json, run_metadata_json,
             status, started_at, finished_at, summary_json, created_at
      FROM eval_runs WHERE id = ?
    `).get(id) as {
      id: string;
      eval_spec_id: string;
      dataset_id: string;
      prompt_ref_type: 'label' | 'version';
      prompt_ref_value: string;
      prompt_name: string | null;
      prompt_version_id: string | null;
      model_config_json: string | null;
      run_metadata_json: string | null;
      status: 'queued' | 'running' | 'done' | 'failed';
      started_at: string | null;
      finished_at: string | null;
      summary_json: string | null;
      created_at: string;
    } | undefined;

    if (!row) return null;

    return {
      id: row.id,
      evalSpecId: row.eval_spec_id,
      datasetId: row.dataset_id,
      promptRefType: row.prompt_ref_type,
      promptRefValue: row.prompt_ref_value,
      promptName: row.prompt_name,
      promptVersionId: row.prompt_version_id,
      modelConfigJson: row.model_config_json,
      runMetadataJson: row.run_metadata_json,
      status: row.status,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      summaryJson: row.summary_json,
      createdAt: row.created_at,
    };
  }

  /**
   * Updates eval run status.
   */
  updateRunStatus(
    id: string,
    status: 'queued' | 'running' | 'done' | 'failed',
    options?: { startedAt?: boolean; finishedAt?: boolean; summaryJson?: string }
  ): void {
    let sql = 'UPDATE eval_runs SET status = ?';
    const params: (string | null)[] = [status];

    if (options?.startedAt) {
      sql += ", started_at = datetime('now')";
    }
    if (options?.finishedAt) {
      sql += ", finished_at = datetime('now')";
    }
    if (options?.summaryJson !== undefined) {
      sql += ', summary_json = ?';
      params.push(options.summaryJson);
    }

    sql += ' WHERE id = ?';
    params.push(id);

    this.db.prepare(sql).run(...params);
  }

  /**
   * Lists eval runs for a spec.
   */
  listRuns(evalSpecId?: string): EvalRun[] {
    let sql = `
      SELECT id, eval_spec_id, dataset_id, prompt_ref_type, prompt_ref_value,
             prompt_name, prompt_version_id, model_config_json, run_metadata_json,
             status, started_at, finished_at, summary_json, created_at
      FROM eval_runs
    `;
    const params: string[] = [];

    if (evalSpecId) {
      sql += ' WHERE eval_spec_id = ?';
      params.push(evalSpecId);
    }

    sql += ' ORDER BY created_at DESC';

    const rows = this.db.prepare(sql).all(...params) as Array<{
      id: string;
      eval_spec_id: string;
      dataset_id: string;
      prompt_ref_type: 'label' | 'version';
      prompt_ref_value: string;
      prompt_name: string | null;
      prompt_version_id: string | null;
      model_config_json: string | null;
      run_metadata_json: string | null;
      status: 'queued' | 'running' | 'done' | 'failed';
      started_at: string | null;
      finished_at: string | null;
      summary_json: string | null;
      created_at: string;
    }>;

    return rows.map(row => ({
      id: row.id,
      evalSpecId: row.eval_spec_id,
      datasetId: row.dataset_id,
      promptRefType: row.prompt_ref_type,
      promptRefValue: row.prompt_ref_value,
      promptName: row.prompt_name,
      promptVersionId: row.prompt_version_id,
      modelConfigJson: row.model_config_json,
      runMetadataJson: row.run_metadata_json,
      status: row.status,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      summaryJson: row.summary_json,
      createdAt: row.created_at,
    }));
  }

  // ========== Eval Item Results ==========

  /**
   * Creates an eval item result.
   */
  createItemResult(params: CreateEvalItemResultParams): string {
    const id = generateId();

    this.db.prepare(`
      INSERT INTO eval_item_results (
        id, eval_run_id, row_index, input_json, output_json, expected_json, scores_json, error_text, usage_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      params.evalRunId,
      params.rowIndex,
      params.inputJson,
      params.outputJson ?? null,
      params.expectedJson ?? null,
      params.scoresJson ?? null,
      params.errorText ?? null,
      params.usageJson ?? null
    );

    return id;
  }

  /**
   * Gets all results for an eval run.
   */
  getResults(evalRunId: string): EvalItemResult[] {
    const rows = this.db.prepare(`
      SELECT id, eval_run_id, row_index, input_json, output_json, expected_json, scores_json, error_text, usage_json
      FROM eval_item_results WHERE eval_run_id = ? ORDER BY row_index
    `).all(evalRunId) as Array<{
      id: string;
      eval_run_id: string;
      row_index: number;
      input_json: string;
      output_json: string | null;
      expected_json: string | null;
      scores_json: string | null;
      error_text: string | null;
      usage_json: string | null;
    }>;

    return rows.map(row => ({
      id: row.id,
      evalRunId: row.eval_run_id,
      rowIndex: row.row_index,
      inputJson: row.input_json,
      outputJson: row.output_json,
      expectedJson: row.expected_json,
      scoresJson: row.scores_json,
      errorText: row.error_text,
      usageJson: row.usage_json,
    }));
  }

  /**
   * Gets paginated results for an eval run with optional status filter.
   * Filter: 'all' | 'pass' | 'fail'
   * - 'pass': no error AND all scores passed
   * - 'fail': has error OR has scores with at least one failure
   */
  getResultsPaginated(
    evalRunId: string,
    options: { page: number; pageSize: number; filter?: 'all' | 'pass' | 'fail' }
  ): { results: EvalItemResult[]; total: number } {
    const { page, pageSize, filter = 'all' } = options;
    const offset = page * pageSize;

    // Build WHERE clause based on filter
    // Pass = no error AND has scores AND all scores passed
    // Fail = has error OR (has scores with at least one failure)
    let filterClause = '';
    if (filter === 'pass') {
      // No error AND has scores AND all scores passed (checked via JSON)
      // SQLite: check that scores_json has at least one "passed":true and no "passed":false
      filterClause = `AND error_text IS NULL AND scores_json IS NOT NULL AND scores_json NOT LIKE '%"passed":false%' AND scores_json LIKE '%"passed":true%'`;
    } else if (filter === 'fail') {
      // Either has an error OR has scores with at least one failure
      filterClause = `AND (error_text IS NOT NULL OR (scores_json IS NOT NULL AND scores_json LIKE '%"passed":false%'))`;
    }

    // Get total count for pagination
    const countRow = this.db.prepare(`
      SELECT COUNT(*) as count
      FROM eval_item_results
      WHERE eval_run_id = ? ${filterClause}
    `).get(evalRunId) as { count: number };

    const rows = this.db.prepare(`
      SELECT id, eval_run_id, row_index, input_json, output_json, expected_json, scores_json, error_text, usage_json
      FROM eval_item_results
      WHERE eval_run_id = ? ${filterClause}
      ORDER BY row_index
      LIMIT ? OFFSET ?
    `).all(evalRunId, pageSize, offset) as Array<{
      id: string;
      eval_run_id: string;
      row_index: number;
      input_json: string;
      output_json: string | null;
      expected_json: string | null;
      scores_json: string | null;
      error_text: string | null;
      usage_json: string | null;
    }>;

    return {
      results: rows.map(row => ({
        id: row.id,
        evalRunId: row.eval_run_id,
        rowIndex: row.row_index,
        inputJson: row.input_json,
        outputJson: row.output_json,
        expectedJson: row.expected_json,
        scoresJson: row.scores_json,
        errorText: row.error_text,
        usageJson: row.usage_json,
      })),
      total: countRow.count,
    };
  }

  /**
   * Batch insert results for better performance.
   */
  batchCreateItemResults(results: CreateEvalItemResultParams[]): void {
    const insert = this.db.prepare(`
      INSERT INTO eval_item_results (
        id, eval_run_id, row_index, input_json, output_json, expected_json, scores_json, error_text, usage_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertMany = this.db.transaction((items: CreateEvalItemResultParams[]) => {
      for (const item of items) {
        insert.run(
          generateId(),
          item.evalRunId,
          item.rowIndex,
          item.inputJson,
          item.outputJson ?? null,
          item.expectedJson ?? null,
          item.scoresJson ?? null,
          item.errorText ?? null,
          item.usageJson ?? null
        );
      }
    });

    insertMany(results);
  }

  /**
   * Gets paginated row indices for an eval run (for anchor-based comparison pagination).
   */
  getRowIndicesPaginated(
    evalRunId: string,
    options: { page: number; pageSize: number }
  ): { rowIndices: number[]; total: number } {
    const { page, pageSize } = options;
    const offset = page * pageSize;

    const countRow = this.db.prepare(`
      SELECT COUNT(*) as count FROM eval_item_results WHERE eval_run_id = ?
    `).get(evalRunId) as { count: number };

    const rows = this.db.prepare(`
      SELECT row_index FROM eval_item_results
      WHERE eval_run_id = ?
      ORDER BY row_index
      LIMIT ? OFFSET ?
    `).all(evalRunId, pageSize, offset) as Array<{ row_index: number }>;

    return {
      rowIndices: rows.map(r => r.row_index),
      total: countRow.count,
    };
  }

  /**
   * Gets results for specific row indices (for comparison alignment).
   */
  getResultsByRowIndices(evalRunId: string, rowIndices: number[]): EvalItemResult[] {
    if (rowIndices.length === 0) return [];

    // Use IN clause with placeholders
    const placeholders = rowIndices.map(() => '?').join(',');
    const rows = this.db.prepare(`
      SELECT id, eval_run_id, row_index, input_json, output_json, expected_json, scores_json, error_text, usage_json
      FROM eval_item_results
      WHERE eval_run_id = ? AND row_index IN (${placeholders})
      ORDER BY row_index
    `).all(evalRunId, ...rowIndices) as Array<{
      id: string;
      eval_run_id: string;
      row_index: number;
      input_json: string;
      output_json: string | null;
      expected_json: string | null;
      scores_json: string | null;
      error_text: string | null;
      usage_json: string | null;
    }>;

    return rows.map(row => ({
      id: row.id,
      evalRunId: row.eval_run_id,
      rowIndex: row.row_index,
      inputJson: row.input_json,
      outputJson: row.output_json,
      expectedJson: row.expected_json,
      scoresJson: row.scores_json,
      errorText: row.error_text,
      usageJson: row.usage_json,
    }));
  }
}
