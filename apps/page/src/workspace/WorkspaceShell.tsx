import type { ReactNode, Ref } from 'react';
import {
  Circle,
  Cog,
  History,
  MessageSquareText,
  PanelLeft,
  Plus,
} from 'lucide-react';
import { panels } from '../editor/messages.en-US';
import { Sidebar } from '../editor/Surfaces';
import { ToolbarControls } from '../editor/Toolbar';
import { Connections } from './Connections';
import { FolderRow } from './DocumentTree';
import { LegalLinks } from './LegalLinks';
import { dialogTitles, workspace } from './messages.en-US';

type TopbarProps = {
  onRefresh?: () => void;
  onLibrary?: () => void;
  onHistory?: () => void;
  onWriting?: () => void;
  writing?: boolean;
  statsRef?: Ref<HTMLDivElement>;
  actions?: ReactNode;
  children?: ReactNode;
};

export function Topbar({
  onRefresh,
  onLibrary,
  onHistory,
  onWriting,
  writing,
  statsRef,
  actions,
  children,
}: TopbarProps) {
  return (
    <header className='topbar'>
      <button
        type='button'
        className='identity'
        aria-label={workspace.refresh}
        onClick={onRefresh}
      >
        gt.page
      </button>
      <button
        type='button'
        className='library-toggle'
        aria-label={workspace.toggleLibrary}
        title={workspace.toggleLibrary}
        onClick={onLibrary}
      >
        <PanelLeft size={16} />
      </button>
      <div className='header-line' />
      {children}
      <div className='actions'>
        <div className='stats-slot' ref={statsRef} />
        {actions ?? (
          <button
            type='button'
            className='history-toggle'
            onClick={onHistory}
            title={dialogTitles.history}
            aria-label={dialogTitles.history}
          >
            <History size={16} />
          </button>
        )}
        <div className='header-line' />
        <button
          type='button'
          className='writing-toggle'
          aria-pressed={writing}
          aria-label={workspace.toggleWriting}
          title={workspace.toggleWriting}
          onClick={onWriting}
        >
          <MessageSquareText size={16} />
        </button>
      </div>
    </header>
  );
}

export function Library({
  enter,
  onNew,
  theme,
  onTheme,
  onSettings,
  repository,
  children,
}: {
  enter?: boolean;
  onNew?: () => void;
  theme?: string;
  onTheme?: () => void;
  onSettings?: () => void;
  repository?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Sidebar
      side='left'
      className='library'
      label={panels.library}
      enter={enter}
    >
      {repository ?? (
        <>
          <button type='button' className='new-doc' onClick={onNew}>
            <Plus size={16} />
            {workspace.newDocument}
          </button>
          <div className='nav-scroll'>{children}</div>
        </>
      )}
      <div className='library-footer'>
        <div>
          <button
            type='button'
            onClick={onSettings}
            aria-label={workspace.settings}
            title={workspace.settings}
          >
            <Cog size={16} />
          </button>
          <button
            type='button'
            className='theme-toggle'
            onClick={onTheme}
            aria-label={workspace.toggleTheme}
            title={theme === 'light' ? workspace.dark : workspace.light}
          >
            <Circle size={16} aria-hidden='true'>
              <path
                d='M12 2a10 10 0 0 0 0 20Z'
                fill='currentColor'
                stroke='none'
              />
            </Circle>
          </button>
          <LegalLinks fromEditor />
        </div>
      </div>
    </Sidebar>
  );
}

// The server and browser show the same controls until IndexedDB has a document.
// File names, save status and grades must come from the active document.
export function OpeningWorkspace({ safe }: { safe: boolean }) {
  return (
    <div
      className='workspace opening'
      data-safe={safe || undefined}
      inert
      aria-busy='true'
    >
      <Topbar />
      <div className='body'>
        <Library>
          <Connections safe={safe} />
          <nav className='documents' aria-label={workspace.documents}>
            <FolderRow />
          </nav>
        </Library>
        <div className='editor-area'>
          <div className='toolbar-frame'>
            <ToolbarControls />
          </div>
        </div>
      </div>
    </div>
  );
}
