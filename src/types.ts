export type AIProvider = 'gemini' | 'openai';

export interface AppSettings {
  githubPat: string;
  githubUsername: string;
  githubName: string;
  githubAvatarUrl: string;
  aiProvider: AIProvider;
  geminiApiKey: string;
  geminiModel: string;
  openaiBaseUrl: string;
  openaiApiKey: string;
  openaiModel: string;
  theme: 'light' | 'dark';
}

export interface AttachedFileMeta {
  id: string;
  name: string;
  size: number;
  type: string;
  uploadMode: 'repo' | 'release';
  releaseDownloadUrl?: string;
}

export interface TaskActionPayload {
  action: 'run_task';
  task_name: string;
  summary_uz: string;
  script_filename: string;
  script_code: string;
  workflow_yaml: string;
  fix_summary?: string;
}

export type TaskPhase =
  | 'planning'
  | 'provisioning'
  | 'running'
  | 'healing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface TaskLogEntry {
  id: string;
  timestamp: number;
  message: string;
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'error';
}

export interface OutputAsset {
  id: number;
  name: string;
  size: number;
  downloadUrl: string;
  contentType: string;
}

export interface WorkflowJobStep {
  name: string;
  status: string;
  conclusion: string | null;
  number: number;
}

export interface WorkflowJobInfo {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  htmlUrl: string;
  steps: WorkflowJobStep[];
}

export interface UploadProgressState {
  fileName: string;
  loaded: number;
  total: number;
  percent: number;
}

export interface TaskExecution {
  id: string;
  taskName: string;
  owner: string;
  repoUrl: string;
  runId?: number;
  runUrl?: string;
  phase: TaskPhase;
  statusLabel: string;
  summaryUz: string;
  scriptFilename: string;
  scriptCode: string;
  workflowYaml: string;
  attachedFiles: AttachedFileMeta[];
  uploadProgress?: UploadProgressState | null;
  healAttempt: number;
  maxHealAttempts: number;
  startedAt: number;
  finishedAt?: number;
  logs: TaskLogEntry[];
  jobs: WorkflowJobInfo[];
  lastErrorLog?: string;
  rawLogCorsBlocked?: boolean;
  outputAssets: OutputAsset[];
  errorMessage?: string;
  originalUserPrompt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  attachments?: AttachedFileMeta[];
  task?: TaskExecution;
  isError?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface GitHubRepoItem {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  html_url: string;
  description: string | null;
  size: number; // KB
  created_at: string;
  updated_at: string;
  language: string | null;
  owner: {
    login: string;
  };
}

export interface GitHubUserInfo {
  login: string;
  name: string | null;
  avatar_url: string;
  rateLimitRemaining?: number;
  rateLimitLimit?: number;
}
