import { createRoot } from 'react-dom/client';
import App from './App';

const container = document.getElementById('root');
if (!container) {
  document.body.innerHTML = '<div style="padding: 20px; color: red;">Error: Root container not found</div>';
} else {
  const root = createRoot(container);
  root.render(<App />);
}
