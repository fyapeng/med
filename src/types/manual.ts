export interface ChapterMeta {
  id: string;
  num: number;
  title: string;
  count: number;
}

export interface SectionMeta {
  num: number;
  ch: string;
  chNum: number;
  title: string;
  leadTopicId: number;
}

export interface CatalogTopic {
  id: number;
  ch: string;
  sec: number;
  t: string;
  d: string;
  s: string;
  h: string[];
  p: string[];
  a: string[];
  c: string[];
  pw?: number;
}

export interface AppendixMeta {
  id: number;
  group: string;
  title: string;
  rowCount: number;
}

export interface ManualCatalog {
  chapters: ChapterMeta[];
  sections: SectionMeta[];
  topics: CatalogTopic[];
  appendices: AppendixMeta[];
}

export type SectionBlock =
  | { type: 'p'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][]; footnotes?: string[] }
  | {
      type: 'figure';
      src: string;
      caption: string;
      legend?: string;
      width: number;
      height: number;
    };

export interface EmbeddedPathwaySection {
  heading: string;
  stage: string;
  items: string[];
}

export interface EmbeddedPathwaySchedule {
  headers: string[];
  rows: string[][];
}

export interface EmbeddedPathway {
  id: number;
  title: string;
  specialty: string;
  isSurgical: boolean;
  procedure: string;
  stayDays: string;
  icd10: string[];
  icd9cm3: string[];
  sections: EmbeddedPathwaySection[];
  schedules: EmbeddedPathwaySchedule[];
}

export interface TopicSection {
  heading: string;
  phases: string[];
  blocks: SectionBlock[];
}

export interface TopicDetail {
  id: number;
  chapterId: string;
  chapterNum: number;
  secNum: number;
  secTitle: string;
  title: string;
  discipline: string;
  aliases: string[];
  codes: string[];
  children: Array<{ id: number; title: string }>;
  clinicalPathways?: EmbeddedPathway[];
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

export type AnatomyView = 'female' | 'male' | 'brain';

export interface AnatomySystem {
  id: string;
  label: string;
}

export interface AtlasTopicRef {
  id: number;
  title: string;
  chapterId: string;
  discipline: string;
  summary: string;
  aliases: string[];
  codes: string[];
}

export interface RegionPin {
  xPct: number;
  yPct: number;
}

export interface AnatomyRegion {
  id: string;
  name: string;
  latin: string;
  system: string;
  systemLabel: string;
  views: AnatomyView[];
  chapterId: string;
  chapterTitle: string;
  chapterCount: number;
  side: 'left' | 'right';
  symptoms: string[];
  redFlag: string;
  evaluationTopics: AtlasTopicRef[];
  diseaseTopics: AtlasTopicRef[];
  pins: Partial<Record<AnatomyView, RegionPin>>;
}

export interface LabPreviewItem {
  name: string;
  specimen: string;
  conventional: string;
  si: string;
  appendixId: number;
}

export interface LabPreviewCategory {
  category: string;
  query: string;
  items: LabPreviewItem[];
}

export interface AnatomyAtlas {
  systems: AnatomySystem[];
  regions: AnatomyRegion[];
  brainRegions: AnatomyRegion[];
  labPreview: LabPreviewCategory[];
}
