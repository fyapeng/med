export interface ChapterMeta {
  id: string;
  num: number;
  title: string;
  count: number;
}

export interface CatalogTopic {
  id: number;
  ch: string;
  t: string;
  d: string;
  s: string;
  h: string[];
  p: string[];
  a: string[];
  c: string[];
}

export interface AppendixMeta {
  id: number;
  group: string;
  title: string;
  rowCount: number;
}

export interface ManualCatalog {
  chapters: ChapterMeta[];
  topics: CatalogTopic[];
  appendices: AppendixMeta[];
}

export type SectionBlock =
  | { type: 'p'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] };

export interface TopicSection {
  heading: string;
  phases: string[];
  blocks: SectionBlock[];
}

export interface TopicDetail {
  id: number;
  chapterId: string;
  title: string;
  discipline: string;
  aliases: string[];
  codes: string[];
  children: Array<{ id: number; title: string }>;
  sections: TopicSection[];
}

export interface ChapterBundle {
  id: string;
  num: number;
  title: string;
  topics: TopicDetail[];
}

export interface FulltextRecord {
  id: number;
  ch: string;
  t: string;
  d: string;
  s: Array<[string, string, string]>;
}

export interface AppendixDetail {
  id: number;
  group: string;
  title: string;
  intro: string[];
  columns: string[];
  notes: string[];
  groups: Array<{ name: string; rows: string[][] }>;
}
