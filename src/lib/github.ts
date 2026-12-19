import { GitHubRepoItem, GitHubUserInfo, OutputAsset, WorkflowJobInfo } from '../types';
import { sleep } from './format';

const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_USER_AGENT = 'Ufq-Supercomputer-Bridge/1.0';

export class GitHubApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
  }
}

function buildHeaders(pat: string, extra?: Record<string, string>): HeadersInit {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${pat.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': GITHUB_USER_AGENT,
    ...extra,
  };
}

function mapGitHubErrorMessage(status: number, fallback: string): string {
  if (status === 401) {
    return "GitHub tokeni noto'g'ri yoki muddati o'tgan. Sozlamalarda PAT ni tekshiring.";
  }
  if (status === 403) {
    if (fallback.toLowerCase().includes('rate limit')) {
      return "GitHub API so'rovlar limiti (rate limit) tugadi. Biroz kutib qayta urinib ko'ring.";
    }
    return "GitHub ruxsati yetarli emas (403). Tokeningizda repo, workflow va delete_repo huquqlari borligini tekshiring.";
  }
  if (status === 404) {
    return `GitHub manbasi topilmadi (404): ${fallback}`;
  }
  if (status === 422) {
    return `GitHub ma'lumotlarni qabul qilmadi (422): ${fallback}`;
  }
  if (status === 429) {
    return "Juda ko'p so'rov yuborildi (429). Biroz kuting.";
  }
  return `GitHub API xatoligi (${status}): ${fallback}`;
}

async function githubRequest<T>(
  pat: string,
  path: string,
  init: RequestInit = {}
): Promise<{ data: T; headers: Headers }> {
  const url = path.startsWith('http') ? path : `${GITHUB_API_BASE}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: buildHeaders(pat, (init.headers as Record<string, string>) || {}),
  });

  if (response.status === 204) {
    return { data: undefined as T, headers: response.headers };
  }

  let bodyText = '';
  try {
    bodyText = await response.text();
  } catch {
    bodyText = '';
  }

  if (!response.ok) {
    let message = response.statusText || "Noma'lum xatolik";
    try {
      const parsed = JSON.parse(bodyText) as { message?: string; errors?: Array<{ message?: string }> };
      if (parsed.message) {
        const extra = parsed.errors?.map((e) => e.message).filter(Boolean).join('; ');
        message = extra ? `${parsed.message} (${extra})` : parsed.message;
      }
    } catch {
      if (bodyText) message = bodyText.slice(0, 200);
    }
    throw new GitHubApiError(mapGitHubErrorMessage(response.status, message), response.status);
  }

  const data = bodyText ? (JSON.parse(bodyText) as T) : (undefined as T);
  return { data, headers: response.headers };
}

export async function verifyGitHubToken(pat: string): Promise<GitHubUserInfo> {
  const { data, headers } = await githubRequest<{
    login: string;
    name: string | null;
    avatar_url: string;
  }>(pat, '/user');

  const remaining = headers.get('x-ratelimit-remaining');
  const limit = headers.get('x-ratelimit-limit');

  return {
    login: data.login,
    name: data.name,
    avatar_url: data.avatar_url,
    rateLimitRemaining: remaining ? Number(remaining) : undefined,
    rateLimitLimit: limit ? Number(limit) : undefined,
  };
}

export async function listUserRepos(pat: string): Promise<GitHubRepoItem[]> {
  const { data } = await githubRequest<GitHubRepoItem[]>(
    pat,
    '/user/repos?sort=created&per_page=50'
  );
  return Array.isArray(data) ? data : [];
}

export async function deleteRepo(pat: string, owner: string, repo: string): Promise<void> {
  await githubRequest<void>(pat, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
    method: 'DELETE',
  });
}

export async function createPublicRepo(
  pat: string,
  baseName: string,
  description: string
): Promise<{ name: string; full_name: string; html_url: string; owner: string }> {
  const attemptCreate = async (repoName: string) => {
    const { data } = await githubRequest<{
      name: string;
      full_name: string;
      html_url: string;
      owner: { login: string };
    }>(pat, '/user/repos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: repoName,
        description: description.slice(0, 280),
        private: false,
        auto_init: true,
      }),
    });
    return {
      name: data.name,
      full_name: data.full_name,
      html_url: data.html_url,
      owner: data.owner.login,
    };
  };

  try {
    return await attemptCreate(baseName);
  } catch (err) {
    if (err instanceof GitHubApiError && err.status === 422) {
      const suffix = Math.floor(1000 + Math.random() * 9000);
      const fallbackName = `${baseName.slice(0, 35)}-${suffix}`;
      return await attemptCreate(fallbackName);
    }
    throw err;
  }
}

export function encodeTextToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      if (commaIndex === -1) {
        reject(new Error(`Faylni o'qib bo'lmadi: ${file.name}`));
        return;
      }
      resolve(result.slice(commaIndex + 1));
    };
    reader.onerror = () => reject(new Error(`Faylni o'qishda xatolik: ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function encodeRepoPath(path: string): string {
  return path
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export async function upsertRepoFile(
  pat: string,
  owner: string,
  repo: string,
  filePath: string,
  contentBase64: string,
  message: string,
  signal?: AbortSignal
): Promise<void> {
  const encodedPath = encodeRepoPath(filePath);
  const endpoint = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;

  for (let attempt = 0; attempt < 4; attempt++) {
    let existingSha: string | undefined;
    try {
      const { data } = await githubRequest<{ sha?: string }>(pat, endpoint, { signal });
      existingSha = data?.sha;
    } catch (err) {
      if (!(err instanceof GitHubApiError) || err.status !== 404) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        // Continue to attempt PUT
      }
    }

    try {
      await githubRequest(pat, endpoint, {
        method: 'PUT',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          content: contentBase64,
          ...(existingSha ? { sha: existingSha } : {}),
        }),
      });
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      const retryable =
        err instanceof GitHubApiError && (err.status === 404 || err.status === 409 || err.status === 422 || err.status === 500);
      if (retryable && attempt < 3) {
        await sleep(1400 * (attempt + 1), signal);
        continue;
      }
      throw err;
    }
  }
}

export async function createRelease(
  pat: string,
  owner: string,
  repo: string,
  tagName: string,
  title: string
): Promise<{ id: number; html_url: string; tag_name: string }> {
  const { data } = await githubRequest<{ id: number; html_url: string; tag_name: string }>(
    pat,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag_name: tagName,
        name: title,
        body: "Vazifa uchun avtomatik yaratilgan fayl ombori.",
        draft: false,
        prerelease: false,
      }),
    }
  );
  return data;
}

export function uploadReleaseAsset(
  pat: string,
  owner: string,
  repo: string,
  releaseId: number,
  file: File,
  onProgress?: (loaded: number, total: number, percent: number) => void,
  signal?: AbortSignal
): Promise<{ browser_download_url: string; name: string }> {
  return new Promise((resolve, reject) => {
    const uploadUrl = `https://uploads.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/releases/${releaseId}/assets?name=${encodeURIComponent(file.name)}`;

    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl, true);
    xhr.setRequestHeader('Authorization', `Bearer ${pat.trim()}`);
    xhr.setRequestHeader('Accept', 'application/vnd.github+json');
    xhr.setRequestHeader('X-GitHub-Api-Version', '2022-11-28');
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    const handleAbort = () => {
      xhr.abort();
      reject(new DOMException('Bekor qilindi', 'AbortError'));
    };

    if (signal) {
      if (signal.aborted) {
        reject(new DOMException('Bekor qilindi', 'AbortError'));
        return;
      }
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(event.loaded, event.total, percent);
      }
    };

    xhr.onload = () => {
      signal?.removeEventListener('abort', handleAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as {
            browser_download_url: string;
            name: string;
          };
          onProgress?.(file.size, file.size, 100);
          resolve(parsed);
        } catch {
          reject(new Error("Release yuklash javobini o'qib bo'lmadi."));
        }
      } else {
        reject(
          new GitHubApiError(
            mapGitHubErrorMessage(xhr.status, xhr.responseText?.slice(0, 180) || xhr.statusText),
            xhr.status
          )
        );
      }
    };

    xhr.onerror = () => {
      signal?.removeEventListener('abort', handleAbort);
      reject(
        new Error(
          `Katta faylni (${file.name}) GitHub Release ga yuklashda tarmoq yoki CORS xatoligi yuz berdi.`
        )
      );
    };

    xhr.send(file);
  });
}

export interface WorkflowRunRecord {
  id: number;
  name: string;
  status: string; // queued | in_progress | completed | waiting | requested
  conclusion: string | null; // success | failure | cancelled | skipped | timed_out | neutral
  html_url: string;
  created_at: string;
  updated_at: string;
  run_number: number;
}

export async function listWorkflowRuns(
  pat: string,
  owner: string,
  repo: string,
  signal?: AbortSignal
): Promise<WorkflowRunRecord[]> {
  const { data } = await githubRequest<{ workflow_runs?: WorkflowRunRecord[] }>(
    pat,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs?per_page=10`,
    { signal }
  );
  return data.workflow_runs || [];
}

export async function listRunJobs(
  pat: string,
  owner: string,
  repo: string,
  runId: number,
  signal?: AbortSignal
): Promise<WorkflowJobInfo[]> {
  const { data } = await githubRequest<{
    jobs?: Array<{
      id: number;
      name: string;
      status: string;
      conclusion: string | null;
      html_url: string;
      steps?: Array<{
        name: string;
        status: string;
        conclusion: string | null;
        number: number;
      }>;
    }>;
  }>(
    pat,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${runId}/jobs`,
    { signal }
  );

  return (data.jobs || []).map((job) => ({
    id: job.id,
    name: job.name,
    status: job.status,
    conclusion: job.conclusion,
    htmlUrl: job.html_url,
    steps: (job.steps || []).map((s) => ({
      name: s.name,
      status: s.status,
      conclusion: s.conclusion,
      number: s.number,
    })),
  }));
}

export async function cancelWorkflowRun(
  pat: string,
  owner: string,
  repo: string,
  runId: number
): Promise<void> {
  await githubRequest(
    pat,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${runId}/cancel`,
    { method: 'POST' }
  );
}

export async function triggerWorkflowDispatch(
  pat: string,
  owner: string,
  repo: string,
  workflowFile = 'run.yml'
): Promise<void> {
  await githubRequest(
    pat,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows/${encodeURIComponent(
      workflowFile
    )}/dispatches`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: 'main' }),
    }
  );
}

export async function fetchFailureDiagnostics(
  pat: string,
  owner: string,
  repo: string,
  runId: number,
  signal?: AbortSignal
): Promise<{ summaryText: string; rawLogCorsBlocked: boolean }> {
  const parts: string[] = [];
  let rawLogCorsBlocked = false;

  try {
    const jobs = await listRunJobs(pat, owner, repo, runId, signal);
    const failedJobs = jobs.filter(
      (j) => j.conclusion === 'failure' || j.conclusion === 'timed_out' || j.conclusion === 'cancelled'
    );
    const targetJobs = failedJobs.length > 0 ? failedJobs : jobs;

    for (const job of targetJobs) {
      parts.push(`Job: ${job.name} (conclusion: ${job.conclusion || job.status})`);
      const failedSteps = job.steps.filter((s) => s.conclusion === 'failure');
      if (failedSteps.length > 0) {
        parts.push(
          `Muvaffaqiyatsiz bosqichlar: ${failedSteps.map((s) => `#${s.number} ${s.name}`).join(', ')}`
        );
      }
      const stepLines = job.steps
        .map((s) => `  - [${s.conclusion || s.status}] ${s.name}`)
        .join('\n');
      if (stepLines) parts.push(stepLines);

      // Fetch check-run annotations (CORS-safe on api.github.com)
      try {
        const { data: annotations } = await githubRequest<
          Array<{ path?: string; start_line?: number; annotation_level?: string; message?: string; title?: string }>
        >(
          pat,
          `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/check-runs/${job.id}/annotations`,
          { signal }
        );
        if (Array.isArray(annotations) && annotations.length > 0) {
          parts.push('Annotatsiyalar:');
          for (const ann of annotations.slice(0, 15)) {
            parts.push(
              `  [${ann.annotation_level || 'error'}] ${ann.title || ''} ${ann.path ? `(${ann.path}:${ann.start_line})` : ''}: ${ann.message || ''}`
            );
          }
        }
      } catch {
        // Ignore annotation fetch failure
      }

      // Attempt to download plain-text job log (may be CORS-blocked on redirect to blob storage in some browsers)
      try {
        const logResp = await fetch(
          `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
            repo
          )}/actions/jobs/${job.id}/logs`,
          {
            headers: buildHeaders(pat),
            signal,
          }
        );
        if (logResp.ok) {
          const text = await logResp.text();
          if (text.trim()) {
            const tail = text.length > 8000 ? text.slice(-8000) : text;
            parts.push(`--- Log oxiri (${job.name}) ---\n${tail}`);
          }
        } else {
          rawLogCorsBlocked = true;
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        rawLogCorsBlocked = true;
        parts.push(
          "(Eslatma: Brauzer CORS cheklovi sababli to'liq xom log fayli o'qilmadi. Yuqoridagi bosqich nomlari va annotatsiyalar asosida xatolikni tahlil qiling.)"
        );
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    parts.push(`Loglarni olishda xatolik: ${err instanceof Error ? err.message : String(err)}`);
  }

  return {
    summaryText: parts.join('\n') || "Aniq xatolik logi topilmadi.",
    rawLogCorsBlocked,
  };
}

export async function fetchOutputReleaseAssets(
  pat: string,
  owner: string,
  repo: string,
  signal?: AbortSignal
): Promise<OutputAsset[]> {
  type ReleaseDto = {
    tag_name: string;
    assets?: Array<{
      id: number;
      name: string;
      size: number;
      browser_download_url: string;
      content_type: string;
    }>;
  };

  let release: ReleaseDto | undefined;
  try {
    const { data } = await githubRequest<ReleaseDto>(
      pat,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/tags/output`,
      { signal }
    );
    release = data;
  } catch {
    try {
      const { data: list } = await githubRequest<ReleaseDto[]>(
        pat,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases`,
        { signal }
      );
      release = list.find((r) => r.tag_name === 'output');
    } catch {
      release = undefined;
    }
  }

  return (release?.assets || []).map((asset) => ({
    id: asset.id,
    name: asset.name,
    size: asset.size,
    downloadUrl: asset.browser_download_url,
    contentType: asset.content_type || 'application/octet-stream',
  }));
}
