const BROADCAST_HTTP_BASE = 'http://127.0.0.1:3030';

function getTauriInvoke() {
  if (typeof window === 'undefined') return null;
  return window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke || null;
}

function toBlobFromIpcBytes(res, mime = 'image/jpeg') {
  if (!res) throw new Error('Tiada data imej daripada backend');
  if (res instanceof ArrayBuffer) return new Blob([res], { type: mime });
  if (ArrayBuffer.isView(res)) return new Blob([res], { type: mime });
  if (Array.isArray(res)) return new Blob([new Uint8Array(res)], { type: mime });
  throw new Error('Format bait imej tidak sah');
}

async function invokeOrHttp(command, args, url, options = {}) {
  const invoke = getTauriInvoke();
  if (invoke) {
    try {
      const res = await invoke(command, args);
      if (res !== undefined) return res;
    } catch (err) {
      if (options.rethrowInvokeError && !String(err?.message || err).includes('not found')) {
        throw err;
      }
    }
  }
  const resp = await fetch(url, {
    method: options.method || 'GET',
    cache: 'no-store',
    ...(options.headers ? { headers: options.headers } : {}),
    ...(options.body !== undefined ? { body: options.body } : {}),
  });
  if (options.binary) {
    if (!resp.ok) {
      const errJson = await resp.json().catch(() => null);
      throw new Error(errJson?.error || `HTTP ${resp.status}`);
    }
    return resp.blob();
  }
  const data = await resp.json();
  if (!resp.ok || data?.ok === false) {
    throw new Error(data?.error || `HTTP ${resp.status}`);
  }
  return options.pick ? options.pick(data) : data;
}

export async function fetchBroadcastLanUrls() {
  return invokeOrHttp('get_lan_urls', undefined, `${BROADCAST_HTTP_BASE}/api/lan-urls`);
}

export async function fireBroadcastDummyTick() {
  return invokeOrHttp('emit_dummy_tick', undefined, `${BROADCAST_HTTP_BASE}/api/dummy-tick`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    pick: (d) => d?.tick || d,
  });
}

export async function listCaptureWindows() {
  return invokeOrHttp('list_capture_windows', undefined, `${BROADCAST_HTTP_BASE}/api/capture/windows`, {
    pick: (d) => d?.windows || [],
  });
}

export async function captureWindowPreviewBlob(windowId) {
  const res = await invokeOrHttp(
    'capture_window_preview',
    { windowId: Number(windowId) },
    `${BROADCAST_HTTP_BASE}/api/capture/preview`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ windowId: Number(windowId) }),
      binary: true,
      rethrowInvokeError: true,
    }
  );
  return res instanceof Blob ? res : toBlobFromIpcBytes(res, 'image/jpeg');
}

export async function pickScreenshotFilePath() {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    return await invoke('pick_screenshot_file');
  } catch {
    return null;
  }
}

export async function loadImagePreviewBlob(filePath) {
  const res = await invokeOrHttp(
    'load_image_preview',
    { filePath: String(filePath || '') },
    `${BROADCAST_HTTP_BASE}/api/capture/load-image`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePath: String(filePath || '') }),
      binary: true,
      rethrowInvokeError: true,
    }
  );
  return res instanceof Blob ? res : toBlobFromIpcBytes(res, 'image/jpeg');
}

export async function loadImageBytesPreviewBlob(arrayBuffer) {
  const res = await invokeOrHttp(
    'load_image_bytes_preview',
    { bytes: Array.from(new Uint8Array(arrayBuffer)) },
    `${BROADCAST_HTTP_BASE}/api/capture/load-bytes`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: arrayBuffer,
      binary: true,
      rethrowInvokeError: true,
    }
  );
  return res instanceof Blob ? res : toBlobFromIpcBytes(res, 'image/jpeg');
}

export async function sampleRoiLuminance(roiConfig) {
  return invokeOrHttp('sample_roi_luminance', { roiConfig }, `${BROADCAST_HTTP_BASE}/api/capture/luminance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(roiConfig),
  });
}

export async function listCalibrationProfiles() {
  return invokeOrHttp('list_calibration_profiles', undefined, `${BROADCAST_HTTP_BASE}/api/calibration/profiles`, {
    pick: (d) => d?.profiles || [],
  });
}

export async function saveCalibrationProfile(profileName, roiConfig) {
  return invokeOrHttp(
    'save_calibration_profile',
    { profileName, roiConfig },
    `${BROADCAST_HTTP_BASE}/api/calibration/profiles`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileName, roiConfig }),
      pick: (d) => d?.profile,
    }
  );
}

export async function deleteCalibrationProfile(profileName) {
  return invokeOrHttp(
    'delete_calibration_profile',
    { profileName },
    `${BROADCAST_HTTP_BASE}/api/calibration/profiles/${encodeURIComponent(profileName)}`,
    {
      method: 'DELETE',
      pick: (d) => Boolean(d?.deleted),
    }
  );
}

export async function getActiveFramePreviewBlob() {
  const res = await invokeOrHttp(
    'get_active_frame_preview',
    undefined,
    `${BROADCAST_HTTP_BASE}/api/capture/active`,
    { binary: true }
  );
  return res instanceof Blob ? res : toBlobFromIpcBytes(res, 'image/jpeg');
}

export async function getAdbScrollStatus() {
  return invokeOrHttp('adb_get_status', undefined, `${BROADCAST_HTTP_BASE}/api/adb/status`);
}

export async function connectAdbShell(target) {
  return invokeOrHttp(
    'adb_connect',
    { target: String(target || '') },
    `${BROADCAST_HTTP_BASE}/api/adb/connect`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: String(target || '') }),
      pick: (d) => d?.status,
      rethrowInvokeError: true,
    }
  );
}

export async function saveAdbScrollProfile(profile) {
  return invokeOrHttp('adb_save_profile', { profile }, `${BROADCAST_HTTP_BASE}/api/adb/profile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
    pick: (d) => d?.profile,
  });
}

export async function runAdbManualScroll({ anchor, windowId = null, roiConfig = null, profile = null }) {
  return invokeOrHttp(
    'adb_manual_scroll',
    {
      anchor,
      windowId: windowId ? Number(windowId) : null,
      roiConfig,
      profile,
    },
    `${BROADCAST_HTTP_BASE}/api/adb/manual`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        anchor,
        windowId: windowId ? Number(windowId) : null,
        ...(roiConfig ? { roiConfig } : {}),
        ...(profile ? { profile } : {}),
      }),
      pick: (d) => d?.status,
      rethrowInvokeError: true,
    }
  );
}

export async function startAdbScheduler({ windowId = null, teamsAlive = 20, roiConfig = null }) {
  return invokeOrHttp(
    'adb_start_scheduler',
    {
      windowId: windowId ? Number(windowId) : null,
      teamsAlive: Number(teamsAlive),
      roiConfig,
    },
    `${BROADCAST_HTTP_BASE}/api/adb/scheduler/start`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        windowId: windowId ? Number(windowId) : null,
        teamsAlive: Number(teamsAlive),
        ...(roiConfig ? { roiConfig } : {}),
      }),
      pick: (d) => d?.status,
      rethrowInvokeError: true,
    }
  );
}

export async function stopAdbScheduler() {
  return invokeOrHttp('adb_stop_scheduler', undefined, `${BROADCAST_HTTP_BASE}/api/adb/scheduler/stop`, {
    method: 'POST',
    pick: (d) => d?.status,
  });
}

export async function updateAdbLiveTeams(teamsAlive, slotDisappeared = false) {
  return invokeOrHttp(
    'adb_update_live_teams',
    {
      teamsAlive: Number(teamsAlive),
      slotDisappeared: Boolean(slotDisappeared),
    },
    `${BROADCAST_HTTP_BASE}/api/adb/scheduler/teams`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teamsAlive: Number(teamsAlive),
        slotDisappeared: Boolean(slotDisappeared),
      }),
      pick: (d) => d?.status,
    }
  );
}

export async function extractDatasetCrops(roiConfig) {
  return invokeOrHttp('extract_dataset_crops', { roiConfig }, `${BROADCAST_HTTP_BASE}/api/dataset/extract`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(roiConfig),
    pick: (d) => d?.result,
    rethrowInvokeError: true,
  });
}

export async function saveDatasetLabels(items) {
  return invokeOrHttp('save_dataset_labels', { items }, `${BROADCAST_HTTP_BASE}/api/dataset/labels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(items),
    pick: (d) => d?.stats,
    rethrowInvokeError: true,
  });
}

export async function getDatasetStats() {
  return invokeOrHttp('get_dataset_stats', undefined, `${BROADCAST_HTTP_BASE}/api/dataset/stats`, {
    pick: (d) => d?.stats,
  });
}

export async function exportDatasetForPython() {
  return invokeOrHttp('export_dataset_for_python', undefined, `${BROADCAST_HTTP_BASE}/api/dataset/export`, {
    method: 'POST',
    pick: (d) => d?.summary,
    rethrowInvokeError: true,
  });
}

export async function pickOnnxModelFilePath() {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    return await invoke('pick_onnx_model_file');
  } catch {
    return null;
  }
}

export async function pickReplayFolderPath() {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    return await invoke('pick_replay_folder');
  } catch {
    return null;
  }
}

export async function getMatchEngineSnapshot(matchId = 'active-match') {
  return invokeOrHttp(
    'get_match_engine_snapshot',
    { matchId },
    `${BROADCAST_HTTP_BASE}/api/engine/snapshot`,
    { pick: (d) => d?.snapshot || d }
  );
}

export async function saveMatchSettings(settings) {
  return invokeOrHttp('save_match_settings', { settings }, `${BROADCAST_HTTP_BASE}/api/engine/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
    pick: (d) => d?.settings || d,
    rethrowInvokeError: true,
  });
}

export async function saveLobbyRoster(matchId, entries) {
  return invokeOrHttp(
    'save_lobby_roster',
    { matchId, entries },
    `${BROADCAST_HTTP_BASE}/api/engine/roster`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchId, entries }),
      pick: (d) => d?.saved ?? d,
      rethrowInvokeError: true,
    }
  );
}

export async function registerAndLoadModel({
  versionTag,
  onnxFilePath,
  validationAccuracy = null,
  trainingSamplesCount = null,
  domain = 'SPECTATOR_3X3',
}) {
  return invokeOrHttp(
    'register_and_load_model',
    { versionTag, onnxFilePath, validationAccuracy, trainingSamplesCount, domain },
    `${BROADCAST_HTTP_BASE}/api/engine/model`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ versionTag, onnxFilePath, validationAccuracy, trainingSamplesCount, domain }),
      rethrowInvokeError: true,
    }
  );
}

export async function resolveVisionAnomaly({
  anomalyId,
  resolvedValue,
  promoteToDataset = true,
  slotNumber = null,
  rowIndex = null,
  source = 'ANOMALY_RESOLVER',
}) {
  return invokeOrHttp(
    'resolve_vision_anomaly',
    { anomalyId, resolvedValue, promoteToDataset, slotNumber, rowIndex, source },
    `${BROADCAST_HTTP_BASE}/api/engine/anomaly/resolve`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        anomalyId,
        resolvedValue,
        promoteToDataset,
        slotNumber,
        rowIndex,
        source,
      }),
      rethrowInvokeError: true,
    }
  );
}

export async function dismissVisionAnomaly(anomalyId) {
  return invokeOrHttp(
    'dismiss_vision_anomaly',
    { anomalyId },
    `${BROADCAST_HTTP_BASE}/api/engine/anomaly/dismiss`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ anomalyId }),
      rethrowInvokeError: true,
    }
  );
}

export async function activateRegisteredModel(versionTagOrObj, domain = null) {
  const payload =
    versionTagOrObj && typeof versionTagOrObj === 'object'
      ? {
          modelId: versionTagOrObj.modelId ?? null,
          versionTag: versionTagOrObj.versionTag ?? null,
          domain: versionTagOrObj.domain ?? null,
        }
      : { modelId: null, versionTag: versionTagOrObj, domain };
  return invokeOrHttp(
    'activate_registered_model',
    payload,
    `${BROADCAST_HTTP_BASE}/api/engine/model/activate`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      rethrowInvokeError: true,
    }
  );
}

export async function inferResultCrop({ imageBase64, minConfidence = 0.8, minMargin = 0.12 }) {
  return invokeOrHttp(
    'infer_result_crop',
    { imageBase64, minConfidence, minMargin },
    `${BROADCAST_HTTP_BASE}/api/engine/infer-result-crop`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64, minConfidence, minMargin }),
      pick: (d) => d?.result || d,
      rethrowInvokeError: true,
    }
  );
}

export async function finalizeMatchAndExport() {
  return invokeOrHttp(
    'finalize_match_and_export',
    undefined,
    `${BROADCAST_HTTP_BASE}/api/engine/finalize`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      rethrowInvokeError: true,
    }
  );
}

export async function runDesktopDiagnostics() {
  return invokeOrHttp(
    'run_desktop_diagnostics',
    undefined,
    `${BROADCAST_HTTP_BASE}/api/engine/diagnostics`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      pick: (d) => d?.report || d,
      rethrowInvokeError: true,
    }
  );
}

export async function manualOverrideTeam({
  slotNumber,
  playerKills = null,
  aliveMask = null,
  isEliminated = null,
}) {
  return invokeOrHttp(
    'manual_override_team',
    { slotNumber, playerKills, aliveMask, isEliminated },
    `${BROADCAST_HTTP_BASE}/api/engine/override`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slotNumber, playerKills, aliveMask, isEliminated }),
      pick: (d) => d?.tick || d,
      rethrowInvokeError: true,
    }
  );
}

export async function runOfflineReplayBenchmark({ folderPath, matchId = 'active-match', roiConfig = null }) {
  return invokeOrHttp(
    'run_offline_replay_benchmark',
    { folderPath, matchId, roiConfig },
    `${BROADCAST_HTTP_BASE}/api/engine/replay`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folderPath,
        matchId,
        ...(roiConfig ? { roiConfig } : {}),
      }),
      pick: (d) => d?.report || d,
      rethrowInvokeError: true,
    }
  );
}
