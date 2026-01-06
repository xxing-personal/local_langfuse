import { useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';

declare global {
    interface Window {
        acquireVsCodeApi: () => any;
    }
}

const vscode = window.acquireVsCodeApi();

export default function App() {
    const [stats, setStats] = useState<any>(null);

    useEffect(() => {
        // Request initial stats
        vscode.postMessage({ command: 'getStats' });

        const handleMessage = (event: MessageEvent) => {
            const message = event.data;
            switch (message.command) {
                case 'stats':
                    setStats(message.data);
                    break;
            }
        };

        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
    }, []);

    return (
        <div style={{ padding: '20px', color: 'var(--vscode-foreground)', fontFamily: 'var(--vscode-font-family)' }}>
            <h1 style={{ marginBottom: '20px' }}>Observability Dashboard</h1>

            {stats ? (
                <>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '20px' }}>
                        <div style={{ background: 'var(--vscode-editor-background)', padding: '20px', borderRadius: '5px', border: '1px solid var(--vscode-widget-border)' }}>
                            <h3 style={{ marginTop: 0 }}>Total Runs</h3>
                            <p style={{ fontSize: '2em', fontWeight: 'bold', margin: '10px 0' }}>{stats.totalRuns}</p>
                        </div>
                        <div style={{ background: 'var(--vscode-editor-background)', padding: '20px', borderRadius: '5px', border: '1px solid var(--vscode-widget-border)' }}>
                            <h3 style={{ marginTop: 0 }}>Success Rate</h3>
                            <p style={{ fontSize: '2em', fontWeight: 'bold', margin: '10px 0' }}>{(stats.successRate * 100).toFixed(1)}%</p>
                        </div>
                        <div style={{ background: 'var(--vscode-editor-background)', padding: '20px', borderRadius: '5px', border: '1px solid var(--vscode-widget-border)' }}>
                            <h3 style={{ marginTop: 0 }}>Total Prompts</h3>
                            <p style={{ fontSize: '2em', fontWeight: 'bold', margin: '10px 0' }}>{stats.totalPrompts}</p>
                        </div>
                    </div>

                    {stats.dailyRuns && (
                        <div style={{ marginTop: '40px', height: '400px', background: 'var(--vscode-editor-background)', padding: '20px', borderRadius: '5px', border: '1px solid var(--vscode-widget-border)' }}>
                            <h3>Runs (Last 7 Days)</h3>
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={stats.dailyRuns}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="var(--vscode-widget-border)" />
                                    <XAxis dataKey="date" stroke="var(--vscode-foreground)" />
                                    <YAxis stroke="var(--vscode-foreground)" />
                                    <Tooltip
                                        contentStyle={{ backgroundColor: 'var(--vscode-editor-background)', borderColor: 'var(--vscode-widget-border)' }}
                                        itemStyle={{ color: 'var(--vscode-foreground)' }}
                                    />
                                    <Bar dataKey="count" fill="var(--vscode-textLink-foreground)" name="Total Runs" />
                                    <Bar dataKey="errors" fill="var(--vscode-errorForeground)" name="Errors" />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    )}

                    {/* Placeholder for future features */}
                    <div style={{ marginTop: '40px' }}>
                        <p><em>Charts and detailed run history coming soon...</em></p>
                    </div>
                </>
            ) : (
                <p>Loading stats...</p>
            )}
        </div>
    );
}
