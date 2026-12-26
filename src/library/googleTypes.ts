import type { DocumentContent, PageDetail } from '../editor/schema.ts';

// Entries follow the projected textblocks in document order, including tables.
// Google indexes are UTF-16 offsets. end includes the paragraph's final LF.
export type GoogleParagraph = {
  start: number;
  end: number;
  // This textblock can be displayed, but a text patch could drop an
  // annotation, change an object or address the wrong character.
  protected?: boolean;
  // Comments can overlap protected text, but still need exact positions.
  invalidOffsets?: boolean;
  inTable: boolean;
  listId?: string;
  nestingLevel?: number;
};

export type GoogleTab = {
  id: string;
  title: string;
  depth: number;
  content: DocumentContent;
  paragraphs: GoogleParagraph[];
  details?: PageDetail[];
};

export type GoogleDocument = {
  id: string;
  title: string;
  revisionId?: string;
  tabs: GoogleTab[];
};
