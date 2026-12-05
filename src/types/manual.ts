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
  | { type: 'table'; headers: string[]; rows: string[][]; footnotes?: string[] }
  | {
      type: 'figure';
      src: string;
      caption: string;
      legend?: string;
      width: number;
      height: number;
    };

export interface PathwayRef {
  id: number;
  title: string;
  specialty: string;
  isSurgical: boolean;
  stayDays: string;
  procedure: string;
}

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
  relatedPathways?: PathwayRef[];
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

export interface PathwayTopicRef {
  id: number;
  title: string;
  discipline: string;
}

export interface PathwaySpecialtyMeta {
  name: string;
  count: number;
  surgicalCount: number;
}

export interface PathwayCatalogItem {
  id: number;
  t: string;
  sp: string;
  sg: boolean;
  pr: string;
  st: string;
  c10: string[];
  c9: string[];
  s: string;
  rt: PathwayTopicRef[];
}

export interface PathwayCatalog {
  specialties: PathwaySpecialtyMeta[];
  pathways: PathwayCatalogItem[];
}

export interface PathwaySection {
  heading: string;
  stage: string;
  items: string[];
}

export interface PathwayScheduleTable {
  headers: string[];
  rows: string[][];
}

export interface PathwayDetail {
  id: number;
  title: string;
  specialty: string;
  isSurgical: boolean;
  procedure: string;
  stayDays: string;
  icd10: string[];
  icd9cm3: string[];
  relatedTopics: PathwayTopicRef[];
  sections: PathwaySection[];
  schedules: PathwayScheduleTable[];
}
