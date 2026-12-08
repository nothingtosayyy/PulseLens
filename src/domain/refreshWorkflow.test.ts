import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_AGENT_CONFIG, INITIAL_TOPICS } from './seedData';
import {
  applyRefreshOutcomeToTopics,
  buildRefreshPlan,
  computeRefreshProgressPct,
  countCompletedSteps,
  createInitialRefreshState,
  reduceRefreshState,
} from './refreshWorkflow';

test('buildRefreshPlan adapts steps, quota, and ETA to each of the 3 division modes', () => {
  const full = buildRefreshPlan({ ...INITIAL_AGENT_CONFIG, divisionMode: 'opencli_agent_full' });
  const prefetch = buildRefreshPlan({
    ...INITIAL_AGENT_CONFIG,
    divisionMode: 'tauri_opencli_prefetch',
  });
  const native = buildRefreshPlan({
    ...INITIAL_AGENT_CONFIG,
    divisionMode: 'native_public_fallback',
  });

  assert.match(full.quotaNote, /5 次/);
  assert.match(prefetch.quotaNote, /1 次/);
  assert.match(native.quotaNote, /不消耗/);
  assert.ok(native.totalDurationMs < full.totalDurationMs);
  assert.equal(full.steps.length, 4);
  assert.equal(prefetch.steps.length, 4);
  assert.equal(native.steps.length, 4);
});

test('pause preserves completed checkpoints and resume continues from current step without restarting', () => {
  let state = createInitialRefreshState();
  state = reduceRefreshState(state, { type: 'OPEN_CONFIRM', config: INITIAL_AGENT_CONFIG });
  assert.equal(state.phase, 'confirm');

  state = reduceRefreshState(state, { type: 'START' });
  assert.equal(state.phase, 'running');
  assert.equal(state.currentStepIndex, 0);

  // Complete step 0, now on step 1
  state = reduceRefreshState(state, { type: 'COMPLETE_CURRENT_STEP' });
  assert.equal(state.currentStepIndex, 1);
  assert.equal(countCompletedSteps(state.plan), 1);

  // Pause mid step 1
  state = reduceRefreshState(state, { type: 'PAUSE' });
  assert.equal(state.phase, 'paused');
  assert.equal(state.plan?.steps[0].status, 'done');
  assert.equal(state.plan?.steps[1].status, 'paused');

  // Re-clicking Refresh while paused reopens modal without wiping progress
  state = reduceRefreshState(state, { type: 'MINIMIZE_MODAL' });
  assert.equal(state.modalOpen, false);
  state = reduceRefreshState(state, { type: 'OPEN_CONFIRM', config: INITIAL_AGENT_CONFIG });
  assert.equal(state.phase, 'paused');
  assert.equal(state.modalOpen, true);
  assert.equal(countCompletedSteps(state.plan), 1);

  // Resume continues cleanly from step 1
  state = reduceRefreshState(state, { type: 'RESUME' });
  assert.equal(state.phase, 'running');
  assert.equal(state.currentStepIndex, 1);
  assert.equal(state.plan?.steps[0].status, 'done');
  assert.equal(state.plan?.steps[1].status, 'running');
});

test('cancelling before step 0 completes immediately cancels without prompting and keeps report untouched', () => {
  let state = createInitialRefreshState();
  state = reduceRefreshState(state, { type: 'OPEN_CONFIRM', config: INITIAL_AGENT_CONFIG });
  state = reduceRefreshState(state, { type: 'START' });

  state = reduceRefreshState(state, { type: 'REQUEST_CANCEL' });
  assert.equal(state.phase, 'cancelled');
  assert.equal(state.cancelResolution, 'discard_all');
  assert.match(state.summaryMessage ?? '', /保持原样/);
});

test('cancelling after step 0 completes prompts confirm_cancel and supports keep_partial or discard_all', () => {
  let state = createInitialRefreshState();
  state = reduceRefreshState(state, { type: 'OPEN_CONFIRM', config: INITIAL_AGENT_CONFIG });
  state = reduceRefreshState(state, { type: 'START' });
  state = reduceRefreshState(state, { type: 'COMPLETE_CURRENT_STEP' });
  state = reduceRefreshState(state, { type: 'COMPLETE_CURRENT_STEP' });
  assert.equal(countCompletedSteps(state.plan), 2);

  // Request cancel -> enters confirm_cancel
  const confirmCancel = reduceRefreshState(state, { type: 'REQUEST_CANCEL' });
  assert.equal(confirmCancel.phase, 'confirm_cancel');

  // Branch A: Keep partial progress
  const kept = reduceRefreshState(confirmCancel, { type: 'CONFIRM_CANCEL_KEEP_PARTIAL' });
  assert.equal(kept.phase, 'cancelled');
  assert.equal(kept.cancelResolution, 'keep_partial');
  assert.equal(countCompletedSteps(kept.plan), 2);
  assert.match(kept.summaryMessage ?? '', /保留前 2 步/);

  // Branch B: Discard all
  const discarded = reduceRefreshState(confirmCancel, { type: 'CONFIRM_CANCEL_DISCARD_ALL' });
  assert.equal(discarded.phase, 'cancelled');
  assert.equal(discarded.cancelResolution, 'discard_all');
  assert.equal(countCompletedSteps(discarded.plan), 0);

  // Branch C: Resume instead of cancelling
  const resumed = reduceRefreshState(confirmCancel, { type: 'RESUME' });
  assert.equal(resumed.phase, 'running');
  assert.equal(resumed.currentStepIndex, 2);
});

test('completing all 4 steps reaches 100% and preserves user read/tracked flags when applying outcome', () => {
  let state = createInitialRefreshState();
  state = reduceRefreshState(state, { type: 'OPEN_CONFIRM', config: INITIAL_AGENT_CONFIG });
  state = reduceRefreshState(state, { type: 'START' });
  for (let i = 0; i < 4; i++) {
    state = reduceRefreshState(state, { type: 'COMPLETE_CURRENT_STEP' });
  }
  assert.equal(state.phase, 'completed');
  assert.equal(computeRefreshProgressPct(state), 100);

  const customized = INITIAL_TOPICS.map((t, i) => (i === 0 ? { ...t, read: true, tracked: true } : t));
  const updated = applyRefreshOutcomeToTopics(customized, 'full');
  assert.equal(updated[0].read, true);
  assert.equal(updated[0].tracked, true);
  assert.match(updated[0].updatedAt, /刚刚更新/);
});
