/**
 * CLI configuration and global options
 */
export interface GlobalOptions {
  /** Path to the database file */
  db?: string;
  /** Verbose output */
  verbose?: boolean;
}

/**
 * Init command options
 */
export interface InitOptions extends GlobalOptions {
  /** Force overwrite existing database */
  force?: boolean;
}

/**
 * Prompt list options
 */
export interface PromptListOptions extends GlobalOptions {
  /** Output format: table, json, or names */
  format?: 'table' | 'json' | 'names';
}

/**
 * Prompt import options
 */
export interface PromptImportOptions extends GlobalOptions {
  /** Label to assign to the imported version */
  label?: string;
  /** Force setting protected labels */
  force?: boolean;
}

/**
 * Prompt export options
 */
export interface PromptExportOptions extends GlobalOptions {
  /** Output file path (defaults to stdout) */
  output?: string;
  /** Version to export (defaults to latest) */
  version?: number;
  /** Label to export */
  label?: string;
}

/**
 * Label set options
 */
export interface LabelSetOptions extends GlobalOptions {
  /** Force move even if label is protected */
  force?: boolean;
}

/**
 * Database doctor options
 */
export interface DbDoctorOptions extends GlobalOptions {
  /** Run VACUUM to compact database */
  vacuum?: boolean;
  /** Check foreign key integrity */
  checkForeignKeys?: boolean;
  /** Check for orphaned records */
  checkOrphans?: boolean;
}

/**
 * Runs preview options
 */
export interface RunsPreviewOptions extends GlobalOptions {
  /** Output format */
  format?: 'table' | 'json';
}

/**
 * Runs import options
 */
export interface RunsImportOptions extends GlobalOptions {
  /** Interactive mode with checkbox selection */
  interactive?: boolean;
  /** Select by line numbers (e.g., "1,3,5-10") */
  select?: string;
  /** Filter by prompt name */
  prompt?: string;
  /** Skip duplicate run IDs (default: true) */
  skipDuplicates?: boolean;
  /** Validate without importing */
  dryRun?: boolean;
  /** Output format */
  format?: 'text' | 'json';
}
