import {
  AppSettings,
  AttachedFileMeta,
  TaskActionPayload,
  TaskExecution,
  TaskLogEntry,
} from '../types';
import { callAIProvider, extractTaskPayload } from './ai';
import { createId, formatBytes, sleep } from './format';
import {
  createPublicRepo,
  createRelease,
  encodeTextToBase64,
  fetchFailureDiagnostics,
  fetchOutputReleaseAssets,
  listRunJobs,
  listWorkflowRuns,
  readFileAsBase64,
  triggerWorkflowDispatch,
  uploadReleaseAsset,
  upsertRepoFile,
  verifyGitHubToken,
} from './github';
import {
  buildSystemPrompt,
  MAX_HEAL_ATTEMPTS,
  POLL_INTERVAL_MS,
} from './systemPrompt';

function makeLog(message: string, tone: TaskLogEntry['tone'] = 'neutral'): TaskLogEntry {
  return {
    id: createId('log'),
    timestamp: Date.now(),
    message,
    tone,
  };
}

export interface RunTaskOptions {
  settings: AppSettings;
  payload: TaskActionPayload;
  rawFiles: Array<{ meta: AttachedFileMeta; file: File }>;
  originalUserPrompt: string;
  signal: AbortSignal;
  initialTask: TaskExecution;
  onUpdate: (next: TaskExecution) => void;
  onRepoCreated?: (owner: string, repoName: string) => void;
}

export async function executeAutonomousTask(options: RunTaskOptions): Promise<TaskExecution> {
  const { settings, payload, rawFiles, signal, onUpdate, onRepoCreated } = options;
  const pat = settings.githubPat.trim();

  let current: TaskExecution = { ...options.initialTask };

  const commitState = (patch: Partial<TaskExecution>, log?: TaskLogEntry) => {
    current = {
      ...current,
      ...patch,
      logs: log ? [...current.logs, log] : current.logs,
    };
    onUpdate(current);
  };

  try {
    // 1. Resolve GitHub owner if not already cached
    let owner = settings.githubUsername.trim();
    if (!owner) {
      commitState(
        { phase: 'provisioning', statusLabel: 'Virtual kompyuter ochilmoqda...' },
        makeLog("GitHub foydalanuvchi nomi aniqlanmoqda...", 'info')
      );
      const user = await verifyGitHubToken(pat);
      owner = user.login;
    }

    // 2. Create public task repository
    commitState(
      {
        phase: 'provisioning',
        statusLabel: 'Virtual kompyuter ochilmoqda...',
        owner,
      },
      makeLog(`Yangi ommaviy repozitoriy yaratilmoqda: ${payload.task_name}`, 'info')
    );

    const created = await createPublicRepo(
      pat,
      payload.task_name,
      `Ufq vazifasi: ${payload.summary_uz}`
    );

    const repoName = created.name;
    owner = created.owner;
    onRepoCreated?.(owner, repoName);

    commitState(
      {
        taskName: repoName,
        owner,
        repoUrl: created.html_url,
      },
      makeLog(`Repozitoriy yaratildi: ${created.full_name}`, 'success')
    );

    // Give GitHub a brief moment to settle the initial main branch
    await sleep(1400, signal);

    // 3. Upload attached files
    const smallFiles = rawFiles.filter((f) => f.meta.uploadMode === 'repo');
    const largeFiles = rawFiles.filter((f) => f.meta.uploadMode === 'release');
    const updatedAttached = [...current.attachedFiles];

    for (const item of smallFiles) {
      commitState(
        {},
        makeLog(
          `Fayl repozitoriyga yuklanmoqda: inputs/${item.meta.name} (${formatBytes(item.meta.size)})`,
          'info'
        )
      );
      const b64 = await readFileAsBase64(item.file);
      await upsertRepoFile(
        pat,
        owner,
        repoName,
        `inputs/${item.meta.name}`,
        b64,
        `Add input file ${item.meta.name} [skip ci]`,
        signal
      );
    }

    if (largeFiles.length > 0) {
      commitState(
        {},
        makeLog(
          `Katta fayllar uchun "input-assets" GitHub Release yaratilmoqda (${largeFiles.length} ta)...`,
          'info'
        )
      );
      const release = await createRelease(pat, owner, repoName, 'input-assets', 'Kirish fayllari');

      for (const item of largeFiles) {
        commitState(
          {
            uploadProgress: {
              fileName: item.meta.name,
              loaded: 0,
              total: item.meta.size,
              percent: 0,
            },
          },
          makeLog(
            `Release asset yuklanmoqda: ${item.meta.name} (${formatBytes(item.meta.size)})`,
            'info'
          )
        );
        const uploaded = await uploadReleaseAsset(
          pat,
          owner,
          repoName,
          release.id,
          item.file,
          (loaded, total, percent) => {
            commitState({
              uploadProgress: { fileName: item.meta.name, loaded, total, percent },
            });
          },
          signal
        );
        const idx = updatedAttached.findIndex((a) => a.id === item.meta.id);
        if (idx !== -1) {
          updatedAttached[idx] = {
            ...updatedAttached[idx],
            releaseDownloadUrl: uploaded.browser_download_url,
          };
        }
      }
      commitState(
        { attachedFiles: updatedAttached, uploadProgress: null },
        makeLog("Barcha katta fayllar Release ga yuklandi.", 'success')
      );
    }

    // 4. Commit script first ([skip ci]), then workflow last so Actions triggers once
    commitState(
      {},
      makeLog(`Skript fayli yozilmoqda: ${payload.script_filename}`, 'info')
    );
    await upsertRepoFile(
      pat,
      owner,
      repoName,
      payload.script_filename,
      encodeTextToBase64(payload.script_code),
      `Add ${payload.script_filename} [skip ci]`,
      signal
    );

    commitState(
      {},
      makeLog("GitHub Actions workflow yozilmoqda: .github/workflows/run.yml", 'info')
    );
    await upsertRepoFile(
      pat,
      owner,
      repoName,
      '.github/workflows/run.yml',
      encodeTextToBase64(payload.workflow_yaml),
      'Add GitHub Actions workflow',
      signal
    );

    // 5. Enter poll + self-healing loop
    return await runPollingAndHealingLoop({
      settings,
      pat,
      owner,
      repoName,
      seenRunIds: new Set<number>(),
      current,
      commitState,
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      commitState(
        {
          phase: 'cancelled',
          statusLabel: 'Bekor qilindi',
          uploadProgress: null,
          finishedAt: Date.now(),
        },
        makeLog("Vazifa foydalanuvchi tomonidan to'xtatildi.", 'warning')
      );
      return current;
    }

    const message = err instanceof Error ? err.message : String(err);
    commitState(
      {
        phase: 'failed',
        statusLabel: 'Xatolik yuz berdi',
        uploadProgress: null,
        errorMessage: message,
        finishedAt: Date.now(),
      },
      makeLog(`Xatolik: ${message}`, 'error')
    );
    return current;
  }
}

export async function runManualHealRetry(options: {
  settings: AppSettings;
  task: TaskExecution;
  pastedErrorLog: string;
  signal: AbortSignal;
  onUpdate: (next: TaskExecution) => void;
}): Promise<TaskExecution> {
  const { settings, pastedErrorLog, signal, onUpdate } = options;
  const pat = settings.githubPat.trim();
  let current: TaskExecution = {
    ...options.task,
    maxHealAttempts: Math.max(options.task.maxHealAttempts, options.task.healAttempt + 1),
    finishedAt: undefined,
    errorMessage: undefined,
  };

  const commitState = (patch: Partial<TaskExecution>, log?: TaskLogEntry) => {
    current = {
      ...current,
      ...patch,
      logs: log ? [...current.logs, log] : current.logs,
    };
    onUpdate(current);
  };

  try {
    const existingRuns = await listWorkflowRuns(pat, current.owner, current.taskName, signal);
    const seenRunIds = new Set(existingRuns.map((r) => r.id));

    await performSelfHealStep({
      settings,
      pat,
      current,
      errorLogText: pastedErrorLog,
      commitState,
      signal,
    });

    return await runPollingAndHealingLoop({
      settings,
      pat,
      owner: current.owner,
      repoName: current.taskName,
      seenRunIds,
      current,
      commitState,
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      commitState(
        { phase: 'cancelled', statusLabel: 'Bekor qilindi', finishedAt: Date.now() },
        makeLog("Qayta urinish bekor qilindi.", 'warning')
      );
      return current;
    }
    const message = err instanceof Error ? err.message : String(err);
    commitState(
      { phase: 'failed', statusLabel: 'Xatolik yuz berdi', errorMessage: message, finishedAt: Date.now() },
      makeLog(`Xatolik: ${message}`, 'error')
    );
    return current;
  }
}

async function performSelfHealStep(args: {
  settings: AppSettings;
  pat: string;
  current: TaskExecution;
  errorLogText: string;
  commitState: (patch: Partial<TaskExecution>, log?: TaskLogEntry) => void;
  signal: AbortSignal;
}): Promise<{ updatedScriptFilename: string; updatedScriptCode: string; updatedWorkflowYaml: string }> {
  const { settings, pat, current, errorLogText, commitState, signal } = args;
  const nextAttempt = current.healAttempt + 1;

  commitState(
    {
      phase: 'healing',
      healAttempt: nextAttempt,
      statusLabel: `O'zini tuzatish (${nextAttempt}/${MAX_HEAL_ATTEMPTS})...`,
    },
    makeLog(
      `Avtomatik tuzatish ${nextAttempt}/${MAX_HEAL_ATTEMPTS}: xatolik AI ga yuborilmoqda...`,
      'warning'
    )
  );

  const healPrompt = `[XATOLIK_TUZATISH]
Asl foydalanuvchi so'rovi: ${current.originalUserPrompt}
Repozitoriy: ${current.taskName}
Urinish: ${nextAttempt}/${MAX_HEAL_ATTEMPTS}

Oldingi skript fayli (${current.scriptFilename}):
\`\`\`
${current.scriptCode}
\`\`\`

Oldingi workflow (.github/workflows/run.yml):
\`\`\`yaml
${current.workflowYaml}
\`\`\`

GitHub Actions xatolik loglari:
\`\`\`
${errorLogText.slice(0, 9000)}
\`\`\`

Iltimos, xatolik sababini aniq toping va tuzatilgan kodni \`\`\`json-task\`\`\` blokida qaytaring. \`task_name\` ni "${current.taskName}" holida qoldiring va \`fix_summary\` maydonida nimani tuzatganingizni o'zbek tilida yozing.`;

  const aiReply = await callAIProvider(
    settings,
    [{ role: 'user', content: healPrompt }],
    buildSystemPrompt(),
    signal
  );

  const { payload: fixedPayload } = extractTaskPayload(aiReply);
  if (!fixedPayload) {
    throw new Error("AI tuzatilgan vazifa JSON blokini qaytara olmadi.");
  }

  commitState(
    {
      scriptFilename: fixedPayload.script_filename,
      scriptCode: fixedPayload.script_code,
      workflowYaml: fixedPayload.workflow_yaml,
    },
    makeLog(
      fixedPayload.fix_summary
        ? `AI tuzatishi: ${fixedPayload.fix_summary}`
        : "AI tuzatilgan skriptni tayyorladi.",
      'info'
    )
  );

  const workflowChanged = fixedPayload.workflow_yaml.trim() !== current.workflowYaml.trim();

  await upsertRepoFile(
    pat,
    current.owner,
    current.taskName,
    fixedPayload.script_filename,
    encodeTextToBase64(fixedPayload.script_code),
    workflowChanged
      ? `Self-heal attempt ${nextAttempt}: update ${fixedPayload.script_filename} [skip ci]`
      : `Self-heal attempt ${nextAttempt}: update ${fixedPayload.script_filename}`,
    signal
  );

  if (workflowChanged) {
    await upsertRepoFile(
      pat,
      current.owner,
      current.taskName,
      '.github/workflows/run.yml',
      encodeTextToBase64(fixedPayload.workflow_yaml),
      `Self-heal attempt ${nextAttempt}: update workflow`,
      signal
    );
  }

  commitState(
    {
      phase: 'provisioning',
      statusLabel: 'Virtual kompyuter ochilmoqda...',
      jobs: [],
    },
    makeLog("Tuzatilgan fayllar saqlandi, yangi workflow ishga tushirilmoqda...", 'info')
  );

  return {
    updatedScriptFilename: fixedPayload.script_filename,
    updatedScriptCode: fixedPayload.script_code,
    updatedWorkflowYaml: fixedPayload.workflow_yaml,
  };
}

async function runPollingAndHealingLoop(args: {
  settings: AppSettings;
  pat: string;
  owner: string;
  repoName: string;
  seenRunIds: Set<number>;
  current: TaskExecution;
  commitState: (patch: Partial<TaskExecution>, log?: TaskLogEntry) => void;
  signal: AbortSignal;
}): Promise<TaskExecution> {
  const { settings, pat, owner, repoName, seenRunIds, signal } = args;
  let state = args.current;

  const update = (patch: Partial<TaskExecution>, log?: TaskLogEntry) => {
    state = {
      ...state,
      ...patch,
      logs: log ? [...state.logs, log] : state.logs,
    };
    args.commitState(patch, log);
  };

  while (true) {
    let activeRunId: number | undefined;
    let waitTicks = 0;
    let dispatchedFallback = false;

    // Wait for a new workflow run to appear
    while (!activeRunId) {
      await sleep(waitTicks === 0 ? 3000 : POLL_INTERVAL_MS, signal);
      waitTicks += 1;

      const runs = await listWorkflowRuns(pat, owner, repoName, signal);
      const newest = runs.find((r) => !seenRunIds.has(r.id));
      if (newest) {
        activeRunId = newest.id;
        seenRunIds.add(newest.id);
        update(
          {
            runId: newest.id,
            runUrl: newest.html_url,
            phase: newest.status === 'in_progress' ? 'running' : 'provisioning',
            statusLabel:
              newest.status === 'in_progress'
                ? 'Bajarilmoqda...'
                : 'Virtual kompyuter ochilmoqda...',
          },
          makeLog(`Workflow #${newest.run_number} topildi (holat: ${newest.status}).`, 'info')
        );
        break;
      }

      if (waitTicks === 5 && !dispatchedFallback) {
        dispatchedFallback = true;
        try {
          await triggerWorkflowDispatch(pat, owner, repoName, 'run.yml');
          update({}, makeLog("Workflow qo'lda ishga tushirildi (workflow_dispatch).", 'info'));
        } catch {
          // Push trigger may still be registering
        }
      }

      if (waitTicks > 24) {
        throw new Error(
          "GitHub Actions ishga tushishi 2 daqiqadan oshdi. Repozitoriyda Actions yoqilganligini tekshiring."
        );
      }
    }

    // Poll until active run completes (every 5 seconds)
    let conclusion: string | null = null;
    while (true) {
      await sleep(POLL_INTERVAL_MS, signal);
      const runs = await listWorkflowRuns(pat, owner, repoName, signal);
      const run = runs.find((r) => r.id === activeRunId);
      if (!run) continue;

      let jobs = state.jobs;
      try {
        jobs = await listRunJobs(pat, owner, repoName, activeRunId, signal);
      } catch {
        // Keep previous jobs snapshot on transient error
      }

      if (run.status === 'completed') {
        conclusion = run.conclusion;
        update({ jobs, runUrl: run.html_url });
        break;
      }

      const isRunning = run.status === 'in_progress';
      const nextPhase = isRunning ? 'running' : 'provisioning';
      const nextLabel = isRunning ? 'Bajarilmoqda...' : 'Virtual kompyuter ochilmoqda...';
      const transitioned = state.phase !== nextPhase;

      update(
        { phase: nextPhase, statusLabel: nextLabel, jobs, runUrl: run.html_url },
        transitioned && isRunning
          ? makeLog("Ubuntu virtual kompyuteri ishga tushdi, skript bajarilmoqda.", 'info')
          : undefined
      );
    }

    if (conclusion === 'success') {
      update({}, makeLog("Workflow muvaffaqiyatli yakunlandi. Natija fayllari olinmoqda...", 'success'));
      await sleep(1000, signal);
      const assets = await fetchOutputReleaseAssets(pat, owner, repoName, signal);
      update(
        {
          phase: 'completed',
          statusLabel: 'Tayyor',
          outputAssets: assets,
          finishedAt: Date.now(),
        },
        makeLog(
          assets.length > 0
            ? `Tayyor! ${assets.length} ta natija fayli yuklab olish uchun mavjud.`
            : "Tayyor! Vazifa yakunlandi (Release da qo'shimcha fayl topilmadi).",
          'success'
        )
      );
      return state;
    }

    if (conclusion === 'cancelled') {
      update(
        { phase: 'cancelled', statusLabel: 'Bekor qilindi', finishedAt: Date.now() },
        makeLog("Workflow GitHub Actions tomonidan bekor qilindi.", 'warning')
      );
      return state;
    }

    // Failure or timed_out
    update({}, makeLog(`Workflow xatolik bilan tugadi (${conclusion}). Loglar olinmoqda...`, 'error'));
    const diagnostics = await fetchFailureDiagnostics(pat, owner, repoName, activeRunId, signal);
    update({
      lastErrorLog: diagnostics.summaryText,
      rawLogCorsBlocked: diagnostics.rawLogCorsBlocked,
    });

    if (state.healAttempt < MAX_HEAL_ATTEMPTS) {
      const healed = await performSelfHealStep({
        settings,
        pat,
        current: state,
        errorLogText: diagnostics.summaryText,
        commitState: (patch, log) => {
          update(patch, log);
        },
        signal,
      });
      state = {
        ...state,
        scriptFilename: healed.updatedScriptFilename,
        scriptCode: healed.updatedScriptCode,
        workflowYaml: healed.updatedWorkflowYaml,
      };
      // Continue while loop to poll the new run
      continue;
    }

    const finalErr = `Vazifa ${MAX_HEAL_ATTEMPTS} marta avtomatik tuzatishdan keyin ham muvaffaqiyatsiz tugadi.`;
    update(
      {
        phase: 'failed',
        statusLabel: 'Xatolik yuz berdi',
        errorMessage: finalErr,
        finishedAt: Date.now(),
      },
      makeLog(finalErr, 'error')
    );
    return state;
  }
}
