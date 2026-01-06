import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Search, Plus, Pencil, Trash2, AlertTriangle, X, Copy, Check, Target, AlertCircle, FileWarning, Lock, Sparkles, Volume2, Image } from 'lucide-react';
import { RowEditor } from './components/RowEditor';
import { GenerateRowsModal } from './components/GenerateRowsModal';
import { MediaPreview, MediaBadge } from './components/MediaPreview';
import { InlineAudioPlayer } from './components/InlineAudioPlayer';
import { HoverThumbnail } from './components/HoverThumbnail';

const vscode = (window as any).acquireVsCodeApi();

interface DatasetInfo {
  id: string;
  name: string;
  storageKind: string;
  path: string | null;
}

interface DatasetData {
  dataset: DatasetInfo;
  totalRows: number;
  isPathBased: boolean;
  isTruncated: boolean;
  hasParseErrors: boolean;
  parseErrorCount: number;
  parseErrorIndices: number[];
  canEdit: boolean;
}

interface MediaRef {
  path: string;
  mimeType?: string;
  transcript?: string;
  description?: string;
}

interface DatasetRow {
  index: number;
  input: Record<string, unknown>;
  expected?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  audio?: MediaRef[];
  images?: MediaRef[];
  _parseError?: boolean;
  _errorMessage?: string;
}

export default function App() {
  const [datasetData, setDatasetData] = useState<DatasetData | null>(null);
  const [rows, setRows] = useState<DatasetRow[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRow, setSelectedRow] = useState<DatasetRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<DatasetRow | null>(null);
  const [isNewRow, setIsNewRow] = useState(false);
  const [deleteConfirmIndex, setDeleteConfirmIndex] = useState<number | null>(null);
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [baseUri, setBaseUri] = useState<string | undefined>(undefined);

  const pageSize = 20;

  // Calculate media summary from current rows
  const mediaSummary = useMemo(() => {
    let totalAudio = 0;
    let totalImages = 0;
    for (const row of rows) {
      if (row.audio) totalAudio += row.audio.length;
      if (row.images) totalImages += row.images.length;
    }
    return { totalAudio, totalImages };
  }, [rows]);

  useEffect(() => {
    let retryCount = 0;
    let retryTimeout: ReturnType<typeof setTimeout>;
    let gotResponse = false;

    const requestData = () => {
      vscode.postMessage({ command: 'getDatasetData' });
      vscode.postMessage({ command: 'getPage', page: 0, pageSize, searchQuery: '' });
    };

    const handleMessage = (event: MessageEvent) => {
      const msg = event.data;
      switch (msg.command) {
        case 'datasetData':
          gotResponse = true;
          setDatasetData(msg.data);
          setBaseUri(msg.data.baseUri);
          setLoading(false);
          setPage(0);
          setSearchQuery('');
          setSelectedRow(null);
          break;
        case 'pageData':
          setRows(msg.data.rows);
          setPage(msg.data.page);
          setTotalPages(msg.data.totalPages);
          break;
        case 'error':
          gotResponse = true;
          setError(msg.message);
          setLoading(false);
          break;
        case 'refresh':
          setLoading(true);
          setError(null);
          setDatasetData(null);
          setRows([]);
          gotResponse = false;
          retryCount = 0;
          requestData();
          break;
      }
    };

    window.addEventListener('message', handleMessage);
    requestData();

    const scheduleRetry = () => {
      if (gotResponse || retryCount >= 3) return;
      retryTimeout = setTimeout(() => {
        if (!gotResponse) {
          retryCount++;
          requestData();
          scheduleRetry();
        }
      }, 200 * Math.pow(2, retryCount));
    };
    scheduleRetry();

    const timeout = setTimeout(() => {
      if (!gotResponse) {
        setError('Timeout: Could not load dataset data');
        setLoading(false);
      }
    }, 5000);

    return () => {
      window.removeEventListener('message', handleMessage);
      clearTimeout(retryTimeout);
      clearTimeout(timeout);
    };
  }, []);

  const handleSearch = useCallback((query: string) => {
    setSearchQuery(query);
    setPage(0);
    vscode.postMessage({ command: 'getPage', page: 0, pageSize, searchQuery: query });
  }, []);

  const handlePageChange = (newPage: number) => {
    if (newPage < 0 || newPage >= totalPages) return;
    setPage(newPage);
    vscode.postMessage({ command: 'getPage', page: newPage, pageSize, searchQuery });
  };

  const handleAddRow = () => {
    if (!datasetData?.canEdit) return;
    setEditingRow(null);
    setIsNewRow(true);
    setIsEditorOpen(true);
  };

  const handleEditRow = (row: DatasetRow) => {
    if (!datasetData?.canEdit) return;
    setEditingRow(row);
    setIsNewRow(false);
    setIsEditorOpen(true);
  };

  const handleDeleteRequest = (index: number) => {
    if (!datasetData?.canEdit) return;
    setDeleteConfirmIndex(index);
  };

  const confirmDelete = () => {
    if (deleteConfirmIndex !== null) {
      vscode.postMessage({ command: 'deleteRow', index: deleteConfirmIndex });
      setDeleteConfirmIndex(null);
      if (selectedRow?.index === deleteConfirmIndex) {
        setSelectedRow(null);
      }
    }
  };

  const handleSaveRow = (data: any) => {
    if (isNewRow) {
      vscode.postMessage({ command: 'addRow', row: data });
    } else if (editingRow) {
      vscode.postMessage({ command: 'updateRow', index: editingRow.index, row: data });
    }
    setIsEditorOpen(false);
  };

  if (loading) {
    return <div className="flex h-screen items-center justify-center text-muted-foreground">Loading dataset...</div>;
  }

  if (error) {
    return <div className="flex h-screen items-center justify-center text-red-500">{error}</div>;
  }

  if (!datasetData) {
    return <div className="flex h-screen items-center justify-center text-muted-foreground">No dataset selected</div>;
  }

  const { dataset, totalRows, isPathBased, isTruncated, hasParseErrors, parseErrorCount, canEdit } = datasetData;

  return (
    <div className="flex flex-col h-screen text-foreground p-4 gap-4 box-border">
      {/* Header */}
      <div className="flex items-center gap-2 mb-2">
        <h1 className="text-xl font-bold">{dataset.name}</h1>
        <span className={`px-2 py-0.5 rounded text-xs ${isPathBased ? 'bg-yellow-500/20 text-yellow-500' : 'bg-green-500/20 text-green-500'}`}>
          {isPathBased ? 'READ-ONLY' : 'EDITABLE'}
        </span>
      </div>

      {/* Warning Banners */}
      {isPathBased && (
        <WarningBanner
          icon={<Lock style={{ width: '14px', height: '14px' }} />}
          title="Read-Only Dataset"
          message="This dataset is stored as an external file. Import it to the database to enable editing."
          variant="warning"
        />
      )}

      {isTruncated && (
        <WarningBanner
          icon={<AlertCircle style={{ width: '14px', height: '14px' }} />}
          title="Dataset Truncated"
          message="This dataset exceeds 10,000 rows. Only the first 10,000 are shown. Editing is disabled to prevent data loss."
          variant="error"
        />
      )}

      {hasParseErrors && (
        <WarningBanner
          icon={<FileWarning style={{ width: '14px', height: '14px' }} />}
          title={`${parseErrorCount} Parse Error${parseErrorCount > 1 ? 's' : ''}`}
          message="Some rows failed to parse as valid JSONL. Fix errors in the source file to enable editing."
          variant="error"
        />
      )}

      {/* Summary Row */}
      <div className="flex items-center gap-4 text-sm text-muted-foreground">
        <div className="flex items-center gap-1">
          <Target style={{ width: '14px', height: '14px' }} />
          <span>{totalRows} rows</span>
        </div>
        {/* Media summary */}
        {mediaSummary.totalAudio > 0 && (
          <div className="flex items-center gap-1">
            <Volume2 style={{ width: '14px', height: '14px' }} className="text-blue-400" />
            <span>{mediaSummary.totalAudio} audio</span>
          </div>
        )}
        {mediaSummary.totalImages > 0 && (
          <div className="flex items-center gap-1">
            <Image style={{ width: '14px', height: '14px' }} className="text-purple-400" />
            <span>{mediaSummary.totalImages} images</span>
          </div>
        )}
        {canEdit && (
          <>
            <button
              onClick={handleAddRow}
              className="flex items-center bg-primary text-primary-foreground text-xs rounded"
              style={{ gap: '4px', paddingLeft: '8px', paddingRight: '10px', paddingTop: '5px', paddingBottom: '5px' }}
            >
              <Plus style={{ width: '12px', height: '12px' }} /> Add Row
            </button>
            <button
              onClick={() => setIsGenerateModalOpen(true)}
              className="flex items-center bg-purple-600 text-white text-xs rounded hover:bg-purple-700"
              style={{ gap: '4px', paddingLeft: '8px', paddingRight: '10px', paddingTop: '5px', paddingBottom: '5px' }}
            >
              <Sparkles style={{ width: '12px', height: '12px' }} /> Generate Rows
            </button>
          </>
        )}
      </div>

      {/* Main Content Area */}
      <div className="flex flex-1 gap-4 min-h-0 overflow-hidden">
        {/* Left Panel: Table */}
        <div className={`flex flex-col transition-all duration-300 ${selectedRow ? 'w-1/2' : 'w-full'}`}>
          {/* Toolbar */}
          <div className="flex items-center justify-between mb-2">
            <div className="relative" style={{ display: 'inline-flex', alignItems: 'center' }}>
              <Search
                className="text-muted-foreground"
                style={{
                  position: 'absolute',
                  left: '10px',
                  width: '14px',
                  height: '14px',
                  pointerEvents: 'none'
                }}
              />
              <input
                type="text"
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => handleSearch(e.target.value)}
                className="bg-secondary text-sm rounded"
                style={{ paddingLeft: '32px', paddingRight: '12px', paddingTop: '6px', paddingBottom: '6px', width: '180px' }}
              />
            </div>
            <div className="text-xs text-muted-foreground">
              Page {page + 1} of {totalPages || 1}
            </div>
          </div>

          {/* Table */}
          <div className="flex-1 overflow-auto border border-border rounded-md">
            <table className="w-full text-left text-sm border-collapse">
              <thead className="bg-secondary/50 sticky top-0 z-10 backdrop-blur-sm">
                <tr>
                  <th className="p-3 font-medium text-muted-foreground w-12 text-center">#</th>
                  <th className="p-3 font-medium text-muted-foreground">Input</th>
                  <th className="p-3 font-medium text-muted-foreground">Expected</th>
                  {(mediaSummary.totalAudio > 0 || mediaSummary.totalImages > 0) && (
                    <th className="p-3 font-medium text-muted-foreground w-32">Media</th>
                  )}
                  {canEdit && <th className="p-3 font-medium text-muted-foreground w-20 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={canEdit ? 4 : 3} className="p-8 text-center text-muted-foreground">
                      {searchQuery ? 'No matches found' : 'No rows in dataset'}
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr
                      key={row.index}
                      onClick={() => setSelectedRow(row)}
                      className={`border-b border-border hover:bg-muted/50 cursor-pointer transition-colors ${
                        selectedRow?.index === row.index ? 'bg-primary/10 hover:bg-primary/20' : ''
                      } ${row._parseError ? 'bg-red-500/10' : ''}`}
                    >
                      <td className="p-3 text-muted-foreground text-center">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          {row._parseError && <AlertTriangle className="text-red-500" style={{ width: '12px', height: '12px' }} />}
                          {row.index + 1}
                        </span>
                      </td>
                      <td className="p-3 opacity-80">
                        <span className="font-mono text-xs">{formatPreview(row.input)}</span>
                      </td>
                      <td className="p-3 opacity-80">
                        <span className="font-mono text-xs text-muted-foreground">{formatPreview(row.expected)}</span>
                      </td>
                      {(mediaSummary.totalAudio > 0 || mediaSummary.totalImages > 0) && (
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            {row.audio && row.audio.length > 0 && (
                              <InlineAudioPlayer
                                src={row.audio[0]}
                                vscode={vscode}
                                compact={true}
                              />
                            )}
                            {row.images && row.images.length > 0 && (
                              <HoverThumbnail
                                images={row.images}
                                maxShow={2}
                                baseUri={baseUri}
                              />
                            )}
                          </div>
                        </td>
                      )}
                      {canEdit && (
                        <td className="p-3 text-right">
                          <div className="flex justify-end gap-2">
                            <button
                              onClick={(e) => { e.stopPropagation(); handleEditRow(row); }}
                              className="hover:bg-secondary rounded text-muted-foreground hover:text-foreground"
                              style={{ padding: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                              title="Edit"
                            >
                              <Pencil style={{ width: '14px', height: '14px' }} />
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); handleDeleteRequest(row.index); }}
                              className="hover:bg-red-500/10 rounded text-muted-foreground hover:text-red-500"
                              style={{ padding: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                              title="Delete"
                            >
                              <Trash2 style={{ width: '14px', height: '14px' }} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex justify-center gap-2 mt-2">
            <button
              className="px-3 py-1 bg-secondary hover:bg-secondary/80 rounded disabled:opacity-50"
              disabled={page === 0}
              onClick={() => handlePageChange(page - 1)}
            >
              Prev
            </button>
            <button
              className="px-3 py-1 bg-secondary hover:bg-secondary/80 rounded disabled:opacity-50"
              disabled={page >= totalPages - 1}
              onClick={() => handlePageChange(page + 1)}
            >
              Next
            </button>
          </div>
        </div>

        {/* Right Panel: Details */}
        {selectedRow && (
          <div className="w-1/2 flex flex-col border-l border-border pl-4 bg-background h-full overflow-hidden animate-in slide-in-from-right-10 duration-200">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">Row Details #{selectedRow.index + 1}</h2>
              <button
                onClick={() => setSelectedRow(null)}
                className="hover:bg-secondary rounded"
                style={{ padding: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X style={{ width: '16px', height: '16px' }} />
              </button>
            </div>

            {selectedRow._parseError && (
              <div className="mb-4 p-2 bg-red-500/10 border border-red-500/30 rounded text-sm text-red-500">
                <div className="flex items-center font-medium mb-1" style={{ gap: '6px' }}>
                  <AlertTriangle style={{ width: '14px', height: '14px' }} /> Parse Error
                </div>
                <div className="text-xs">{selectedRow._errorMessage || 'Failed to parse this row as valid JSON'}</div>
              </div>
            )}

            <div className="flex-1 overflow-auto" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <JsonSection title="INPUT" data={selectedRow.input} />
              {selectedRow.expected && <JsonSection title="EXPECTED OUTPUT" data={selectedRow.expected} />}
              {selectedRow.metadata && <JsonSection title="METADATA" data={selectedRow.metadata} />}
              {(selectedRow.audio || selectedRow.images) && (
                <MediaPreview
                  audio={selectedRow.audio}
                  images={selectedRow.images}
                  vscode={vscode}
                  baseUri={baseUri}
                />
              )}
            </div>
            {canEdit && (
              <div className="flex mt-4 pt-4 border-t border-border" style={{ gap: '8px' }}>
                <button
                  onClick={() => handleEditRow(selectedRow)}
                  className="flex items-center bg-secondary hover:bg-secondary/80 rounded text-sm"
                  style={{ gap: '6px', paddingLeft: '12px', paddingRight: '14px', paddingTop: '8px', paddingBottom: '8px' }}
                >
                  <Pencil style={{ width: '14px', height: '14px' }} /> Edit
                </button>
                <button
                  onClick={() => handleDeleteRequest(selectedRow.index)}
                  className="flex items-center border border-red-500/30 text-red-500 hover:bg-red-500/10 rounded text-sm"
                  style={{ gap: '6px', paddingLeft: '12px', paddingRight: '14px', paddingTop: '8px', paddingBottom: '8px' }}
                >
                  <Trash2 style={{ width: '14px', height: '14px' }} /> Delete
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Row Editor Modal */}
      {isEditorOpen && (
        <RowEditor
          initialData={editingRow ? { input: editingRow.input, expected: editingRow.expected, metadata: editingRow.metadata } : undefined}
          isNew={isNewRow}
          onSave={handleSaveRow}
          onCancel={() => setIsEditorOpen(false)}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmIndex !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm"
          style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
        >
          <div className="bg-card border border-border rounded-lg shadow-lg" style={{ padding: '24px', maxWidth: '360px', width: '100%' }}>
            <div className="flex items-center text-red-500" style={{ gap: '8px', marginBottom: '16px' }}>
              <AlertTriangle style={{ width: '18px', height: '18px' }} />
              <h3 className="font-semibold">Delete Row?</h3>
            </div>
            <p className="text-sm text-muted-foreground" style={{ marginBottom: '20px' }}>
              Are you sure you want to delete row #{deleteConfirmIndex + 1}? This cannot be undone.
            </p>
            <div className="flex justify-end" style={{ gap: '8px' }}>
              <button
                onClick={() => setDeleteConfirmIndex(null)}
                className="hover:bg-secondary rounded text-sm"
                style={{ paddingLeft: '14px', paddingRight: '14px', paddingTop: '8px', paddingBottom: '8px' }}
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                className="bg-red-600 text-white hover:bg-red-700 rounded text-sm"
                style={{ paddingLeft: '14px', paddingRight: '14px', paddingTop: '8px', paddingBottom: '8px' }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Generate Rows Modal */}
      {isGenerateModalOpen && (
        <GenerateRowsModal
          vscode={vscode}
          onClose={() => setIsGenerateModalOpen(false)}
          onSuccess={(count) => {
            setIsGenerateModalOpen(false);
            // The panel will send a refresh message after generation
          }}
        />
      )}
    </div>
  );
}

function WarningBanner({ icon, title, message, variant }: { icon: React.ReactNode; title: string; message: string; variant: 'warning' | 'error' }) {
  const bgColor = variant === 'error' ? 'bg-red-500/10 border-red-500/30' : 'bg-yellow-500/10 border-yellow-500/30';
  const textColor = variant === 'error' ? 'text-red-500' : 'text-yellow-500';

  return (
    <div className={`p-3 rounded border ${bgColor}`}>
      <div className={`flex items-center ${textColor} font-medium text-sm`} style={{ gap: '8px' }}>
        <span style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>{icon}</span>
        <span>{title}</span>
      </div>
      <div className="text-xs text-muted-foreground" style={{ marginTop: '4px', marginLeft: '22px' }}>{message}</div>
    </div>
  );
}

function formatPreview(obj: unknown): string {
  if (!obj) return '-';
  if (typeof obj === 'string') return obj.length > 60 ? obj.slice(0, 60) + '...' : obj;
  const str = JSON.stringify(obj);
  return str.length > 60 ? str.slice(0, 60) + '...' : str;
}

function highlightJson(json: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < json.length) {
    const char = json[i];

    // Whitespace and structural characters
    if (char === ' ' || char === '\n' || char === '\t' || char === ',' || char === ':' || char === '{' || char === '}' || char === '[' || char === ']') {
      tokens.push(<span key={key++} className="text-foreground">{char}</span>);
      i++;
      continue;
    }

    // String (key or value)
    if (char === '"') {
      let end = i + 1;
      while (end < json.length && (json[end] !== '"' || json[end - 1] === '\\')) {
        end++;
      }
      end++; // Include closing quote
      const str = json.slice(i, end);

      // Check if this is a key (followed by colon)
      let afterStr = end;
      while (afterStr < json.length && (json[afterStr] === ' ' || json[afterStr] === '\n' || json[afterStr] === '\t')) {
        afterStr++;
      }
      const isKey = json[afterStr] === ':';

      tokens.push(
        <span key={key++} className={isKey ? 'text-blue-400' : 'text-green-400'}>
          {str}
        </span>
      );
      i = end;
      continue;
    }

    // Number
    if (char === '-' || (char >= '0' && char <= '9')) {
      let end = i;
      while (end < json.length && (json[end] === '-' || json[end] === '.' || json[end] === 'e' || json[end] === 'E' || json[end] === '+' || (json[end] >= '0' && json[end] <= '9'))) {
        end++;
      }
      tokens.push(<span key={key++} className="text-orange-400">{json.slice(i, end)}</span>);
      i = end;
      continue;
    }

    // Boolean or null
    if (json.slice(i, i + 4) === 'true') {
      tokens.push(<span key={key++} className="text-purple-400">true</span>);
      i += 4;
      continue;
    }
    if (json.slice(i, i + 5) === 'false') {
      tokens.push(<span key={key++} className="text-purple-400">false</span>);
      i += 5;
      continue;
    }
    if (json.slice(i, i + 4) === 'null') {
      tokens.push(<span key={key++} className="text-red-400">null</span>);
      i += 4;
      continue;
    }

    // Fallback
    tokens.push(<span key={key++}>{char}</span>);
    i++;
  }

  return tokens;
}

function JsonSection({ title, data }: { title: string; data: unknown }) {
  const [copied, setCopied] = useState(false);
  const jsonString = JSON.stringify(data, null, 2);

  const handleCopy = () => {
    navigator.clipboard.writeText(jsonString);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{title}</span>
        <button
          onClick={handleCopy}
          className="hover:bg-secondary rounded text-muted-foreground"
          style={{ padding: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          title="Copy"
        >
          {copied
            ? <Check className="text-green-500" style={{ width: '14px', height: '14px' }} />
            : <Copy style={{ width: '14px', height: '14px' }} />
          }
        </button>
      </div>
      <div className="bg-secondary/50 border border-border rounded p-3">
        <pre className="text-xs font-mono whitespace-pre-wrap overflow-auto max-h-48">{highlightJson(jsonString)}</pre>
      </div>
    </div>
  );
}
