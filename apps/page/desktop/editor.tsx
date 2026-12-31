import { createRoot } from 'react-dom/client';
import '../src/workspace/appearance.js';
import '../src/workspace/host.css';
import '../src/workspace/githubCommit.css';
import '../src/workspace/githubSettings.css';
import '../src/editor/page.css';
import '../src/editor/surfaces.css';
import { Workspace } from '../src/workspace/Workspace';

createRoot(document.getElementById('root')!).render(<Workspace />);
