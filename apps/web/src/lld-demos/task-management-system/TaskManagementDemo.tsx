import { useRef, useState } from 'react';
import {
  badgeVariants,
  buttonVariants,
  filterTabVariants,
  inputVariants,
  metricPanelVariants,
  panelVariants,
  segmentedGroupVariants,
  tagVariants,
  TextField,
} from '@repo/ui';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Database,
  Eye,
  Plus,
  Trash2,
  UserPlus,
  Zap,
} from 'lucide-react';
import type { LldDemoComponentProps } from '../../components/LldDemoShell';
import {
  DEMO_USERS,
  TaskManagementEngine,
  type EventTone,
  type SubscriberConfig,
  type TaskRecord,
  type TaskStatus,
} from './engine';

const STATUS_COLUMNS: Array<{ key: TaskStatus; label: string }> = [
  { key: 'TODO', label: 'TODO' },
  { key: 'IN_PROGRESS', label: 'IN_PROGRESS' },
  { key: 'DONE', label: 'DONE' },
];

const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
  TODO: 'IN_PROGRESS',
  IN_PROGRESS: 'DONE',
  DONE: 'TODO',
};

const EVENT_TONE_CLASS: Record<EventTone, string> = {
  neutral: 'text-[var(--ink-secondary)]',
  success: 'text-[var(--brand-emerald)]',
  warning: 'text-[#8c6409] dark:text-[#e3b962]',
  error: 'text-[var(--brand-rose)]',
};

export default function TaskManagementDemo({ onStatus }: LldDemoComponentProps) {
  const engineRef = useRef<TaskManagementEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new TaskManagementEngine({ cacheCapacity: 2 });
  }
  const engine = engineRef.current;

  const [snap, setSnap] = useState(() => engine.getSnapshot());
  const [titleInput, setTitleInput] = useState('');
  const [assigneeInput, setAssigneeInput] = useState<string>('alice');

  const sync = (tone?: EventTone, message?: string) => {
    const next = engine.getSnapshot();
    setSnap(next);
    if (tone && message) {
      onStatus?.({ tone, message });
    } else if (next.trace[0]) {
      onStatus?.({
        tone: next.trace[0].tone,
        message: `${next.trace[0].layer} · ${next.trace[0].detail}`,
      });
    }
  };

  const handleCreate = () => {
    try {
      const task = engine.saveTask(titleInput, assigneeInput || null, 'TODO');
      setTitleInput('');
      sync('success', `SAVED · ${task.id} "${task.title}" written through to DB & LRU cache`);
    } catch (err) {
      onStatus?.({
        tone: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleInspect = (id: string) => {
    const res = engine.getTask(id);
    if (!res.task) {
      sync('error', `NOT_FOUND · ${id}`);
      return;
    }
    sync(
      res.cacheHit ? 'success' : 'warning',
      res.cacheHit
        ? `CACHE HIT · ${id} served from InMemoryCache (promoted to LRU HEAD)`
        : `CACHE MISS · ${id} loaded from InMemoryTaskDao & backfilled into cache`,
    );
  };

  const handleCycleStatus = (task: TaskRecord) => {
    const nextStatus = NEXT_STATUS[task.status];
    engine.updateTask({ id: task.id, status: nextStatus });
    sync('success', `DTO UPDATE · ${task.id}: ${task.status} → ${nextStatus} (events flushed)`);
  };

  const handleCycleAssignee = (task: TaskRecord) => {
    const options: Array<string | null> = [...DEMO_USERS, null];
    const currentIdx = options.indexOf(task.assignee);
    const nextAssignee = options[(currentIdx + 1) % options.length];
    engine.updateTask({ id: task.id, assignee: nextAssignee });
    sync(
      'success',
      `DTO UPDATE · ${task.id} assignee: ${task.assignee ?? 'unassigned'} → ${nextAssignee ?? 'unassigned'}`,
    );
  };

  const handleDelete = (id: string) => {
    engine.deleteTask(id);
    sync('error', `DELETE · ${id} removed from DB & invalidated in LRU cache`);
  };

  const handleCapacityChange = (cap: number) => {
    engine.setCacheCapacity(cap);
    sync();
  };

  const handleDuplicateSubscribe = () => {
    const res = engine.registerSubscriber('email');
    sync(
      res.added ? 'success' : 'warning',
      res.added
        ? 'SUBSCRIBED · EmailNotifier added'
        : 'DEDUPED · CopyOnWriteArrayList.addIfAbsent() blocked duplicate EmailNotifier',
    );
  };

  const handleToggleSub = (id: SubscriberConfig['id']) => {
    engine.toggleSubscriber(id);
    sync();
  };

  const handleToggleSubFailure = (id: SubscriberConfig['id']) => {
    engine.toggleSubscriberFailure(id);
    sync();
  };

  const cacheSet = new Set(snap.cacheOrder);

  return (
    <div className="space-y-5">
      {/* 1. SERVICE LAYER GATE: CREATE TASK (DTO -> AGGREGATE -> WRITE-THROUGH) */}
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-2 flex-1 min-w-0">
          <input
            type="text"
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate();
            }}
            placeholder="New task title (e.g. Add Redis Read Replica)"
            aria-label="New task title"
            className={inputVariants({ size: 'sm', className: 'flex-1 min-w-0' })}
          />

          <div className="flex items-center gap-1.5 shrink-0">
            <div className={segmentedGroupVariants()}>
              {DEMO_USERS.map((u) => (
                <button
                  key={u}
                  type="button"
                  data-active={assigneeInput === u ? 'true' : 'false'}
                  onClick={() => setAssigneeInput(assigneeInput === u ? '' : u)}
                  className={filterTabVariants({ size: 'xs', className: 'normal-case tracking-normal' })}
                >
                  {u}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleCreate}
              className={buttonVariants({ variant: 'primary', size: 'sm' })}
            >
              <Plus size={13} />
              <span>Save Task</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <TextField type="label" size="sm" as="span">
            LRU Cap
          </TextField>
          <div className={segmentedGroupVariants()}>
            {[2, 3, 4].map((cap) => (
              <button
                key={cap}
                type="button"
                data-active={snap.cacheCapacity === cap ? 'true' : 'false'}
                onClick={() => handleCapacityChange(cap)}
                className={filterTabVariants({ size: 'xs' })}
              >
                {cap}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 2. TASK BOARD (AGGREGATE ROOT LIFECYCLE) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {STATUS_COLUMNS.map((col) => {
          const items = snap.tasks.filter((t) => t.status === col.key);
          return (
            <div
              key={col.key}
              className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col"
            >
              <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] flex items-center justify-between gap-2">
                <TextField type="label" size="sm" as="span" className="text-[var(--ink-primary)]">
                  {col.label}
                </TextField>
                <span className={tagVariants({ variant: 'default', className: 'px-1.5 py-0 text-[10px]' })}>
                  {items.length}
                </span>
              </div>

              <div className="p-2.5 space-y-2.5 min-h-[120px]">
                {items.length === 0 ? (
                  <TextField type="small" as="div" className="py-4 text-center">
                    No tasks
                  </TextField>
                ) : (
                  items.map((task) => {
                    const isCached = cacheSet.has(task.id);
                    const isLastLookup = snap.lastLookup?.id === task.id;
                    return (
                      <div
                        key={task.id}
                        className={panelVariants({
                          variant:
                            isLastLookup && snap.lastLookup?.outcome === 'HIT'
                              ? 'status-success'
                              : isLastLookup && snap.lastLookup?.outcome === 'MISS'
                                ? 'status-warning'
                                : 'default',
                          className: 'p-2.5 space-y-2',
                        })}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className={tagVariants({ variant: 'default', className: 'px-1.5 py-0 text-[10px]' })}>
                            {task.id}
                          </span>
                          <span
                            className={badgeVariants({
                              variant: isCached ? 'success' : 'outline',
                              size: 'xs',
                              className: 'text-[9px] px-1.5 py-0',
                            })}
                          >
                            {isCached ? 'CACHED' : 'DB ONLY'}
                          </span>
                        </div>

                        <div className="font-sans text-sm font-medium text-[var(--ink-primary)] leading-snug">
                          {task.title}
                        </div>

                        <div className="flex items-center justify-between gap-1.5 text-[11px] font-mono text-[var(--ink-muted)]">
                          <span>@{task.assignee ?? 'unassigned'}</span>
                        </div>

                        <div className="flex flex-wrap gap-1 pt-1.5 border-t border-[var(--border-subtle)]">
                          <button
                            type="button"
                            onClick={() => handleInspect(task.id)}
                            className={buttonVariants({ variant: 'secondary', size: 'xs', className: 'px-1.5' })}
                            title={`GET ${task.id} (Cache-Aside lookup)`}
                          >
                            <Eye size={11} />
                            <span>GET</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCycleStatus(task)}
                            className={buttonVariants({ variant: 'outline', size: 'xs', className: 'px-1.5' })}
                            title={`Move ${task.id} to ${NEXT_STATUS[task.status]}`}
                          >
                            <ArrowRight size={11} />
                            <span>{NEXT_STATUS[task.status] === 'IN_PROGRESS' ? 'Start' : NEXT_STATUS[task.status] === 'DONE' ? 'Done' : 'Reopen'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCycleAssignee(task)}
                            className={buttonVariants({ variant: 'outline', size: 'xs', className: 'px-1.5' })}
                            title="Reassign task (emits TASK_ASSIGNEE_CHANGED)"
                          >
                            <UserPlus size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(task.id)}
                            className={buttonVariants({ variant: 'ghost', size: 'xs', className: 'px-1 ml-auto text-[var(--ink-subtle)] hover:text-[var(--brand-rose)]' })}
                            aria-label={`Delete ${task.id}`}
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 3. PERSISTENCE LAYER: LRU CACHE + SINGLETON DB */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* InMemoryCache (LRU Doubly Linked List) */}
        <div className="lg:col-span-7 border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-1.5">
              <Zap size={13} className="text-[var(--brand-emerald)]" aria-hidden="true" />
              <TextField type="label" size="sm" as="span" className="text-[var(--ink-primary)]">
                CacheDao · InMemoryCache (LRU)
              </TextField>
            </div>
            <span className={tagVariants({ variant: 'default' })}>
              {snap.cacheOrder.length}/{snap.cacheCapacity} slots
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-h-[54px]">
            <span className={tagVariants({ variant: 'success' })}>HEAD</span>
            {snap.cacheOrder.length === 0 ? (
              <TextField type="small">Empty cache</TextField>
            ) : (
              snap.cacheOrder.map((id) => {
                const isVictim = snap.cacheEvictionCandidate === id;
                const task = snap.tasks.find((t) => t.id === id);
                return (
                  <div key={id} className="inline-flex items-center gap-2">
                    <span className="font-mono text-xs text-[var(--ink-subtle)]" aria-hidden="true">↔</span>
                    <button
                      type="button"
                      onClick={() => handleInspect(id)}
                      className={buttonVariants({
                        variant: isVictim ? 'tonal' : 'default',
                        size: 'xs',
                        className: 'normal-case tracking-normal font-mono',
                      })}
                      title={`GET ${id} to promote to HEAD`}
                    >
                      <span>{id}</span>
                      {task && <span className="text-[var(--ink-muted)] truncate max-w-[100px]">{task.title}</span>}
                      {isVictim && <span className="text-[var(--brand-rose)] font-semibold">LRU</span>}
                    </button>
                  </div>
                );
              })
            )}
            <span className="font-mono text-xs text-[var(--ink-subtle)]" aria-hidden="true">↔</span>
            <span className={tagVariants({ variant: 'default' })}>TAIL</span>
          </div>
        </div>

        {/* InMemoryTaskDao (Singleton DB) */}
        <div className="lg:col-span-5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-1.5">
              <Database size={13} className="text-[var(--ink-primary)]" aria-hidden="true" />
              <TextField type="label" size="sm" as="span" className="text-[var(--ink-primary)]">
                TaskDao · Singleton DB
              </TextField>
            </div>
            <span className={tagVariants({ variant: 'default' })}>
              {snap.tasks.length} rows
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5 min-h-[54px] items-start">
            {snap.tasks.map((t) => {
              const hot = cacheSet.has(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleInspect(t.id)}
                  className={buttonVariants({
                    variant: hot ? 'secondary' : 'outline',
                    size: 'xs',
                    className: 'font-mono normal-case tracking-normal',
                  })}
                  title={`GET ${t.id} (${hot ? 'in cache' : 'DB only — will miss'})`}
                >
                  <span>{t.id}</span>
                  <span className={hot ? 'text-[var(--brand-emerald)]' : 'text-[var(--ink-subtle)]'}>
                    {hot ? '●' : '○'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4. NOTIFICATION SUBSYSTEM: OBSERVER PATTERN & FAILURE ISOLATION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-1.5">
              <Bell size={13} className="text-[var(--accent)]" aria-hidden="true" />
              <TextField type="label" size="sm" as="span" className="text-[var(--ink-primary)]">
                DefaultEventPublisher
              </TextField>
            </div>
            <button
              type="button"
              onClick={handleDuplicateSubscribe}
              className={buttonVariants({ variant: 'outline', size: 'xs' })}
            >
              Test Dup Sub
            </button>
          </div>

          <div className="space-y-2">
            {snap.subscribers.map((sub) => (
              <div
                key={sub.id}
                className={panelVariants({
                  variant: !sub.registered ? 'inset' : sub.simulateFailure ? 'status-error' : 'default',
                  className: 'px-2.5 py-2 flex flex-wrap items-center justify-between gap-2',
                })}
              >
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold text-[var(--ink-primary)]">
                    {sub.label}
                  </div>
                  <TextField type="small" as="div">
                    ok: {sub.deliveredCount} · err: {sub.failedCount}
                  </TextField>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleToggleSubFailure(sub.id)}
                    className={buttonVariants({
                      variant: sub.simulateFailure ? 'danger' : 'outline',
                      size: 'xs',
                    })}
                    title="Toggle simulated subscriber timeout"
                  >
                    {sub.simulateFailure ? 'Failing' : 'Healthy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleSub(sub.id)}
                    className={buttonVariants({
                      variant: sub.registered ? 'secondary' : 'outline',
                      size: 'xs',
                    })}
                  >
                    {sub.registered ? 'On' : 'Off'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col">
          <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] flex items-center justify-between">
            <TextField type="label" size="sm" as="span">
              Async Subscriber Deliveries
            </TextField>
            <TextField type="small" as="span">
              {snap.deliveries.length} logged
            </TextField>
          </div>
          <div className="max-h-44 overflow-y-auto divide-y divide-[var(--border-subtle)] font-mono text-[11px]">
            {snap.deliveries.length === 0 ? (
              <div className="px-3.5 py-4 text-[var(--ink-subtle)]">
                Create, start, or reassign a task to watch Virtual-Thread fan-out and failure isolation.
              </div>
            ) : (
              snap.deliveries.slice(0, 12).map((d) => (
                <div key={d.id} className="px-3.5 py-2 flex items-start gap-2">
                  {d.ok ? (
                    <CheckCircle2 size={12} className="text-[var(--brand-emerald)] shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <AlertTriangle size={12} className="text-[var(--brand-rose)] shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <span className="font-semibold text-[var(--ink-primary)]">{d.subscriberLabel}</span>{' '}
                    <span className="text-[var(--ink-subtle)]">[{d.eventName} · {d.entityId}]</span>{' '}
                    <span className={d.ok ? 'text-[var(--ink-secondary)]' : 'text-[var(--brand-rose)]'}>
                      {d.detail}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 5. METRICS & REPOSITORY TRACE */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">DB Tasks</TextField>
          <span className="font-mono text-lg font-semibold text-[var(--ink-primary)] tabular-nums">{snap.metrics.totalTasks}</span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">Cache Hits</TextField>
          <span className="font-mono text-lg font-semibold text-[var(--brand-emerald)] tabular-nums">{snap.metrics.cacheHits}</span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">Cache Misses</TextField>
          <span className="font-mono text-lg font-semibold text-[#8c6409] dark:text-[#e3b962] tabular-nums">{snap.metrics.cacheMisses}</span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">Evictions</TextField>
          <span className="font-mono text-lg font-semibold text-[var(--brand-rose)] tabular-nums">{snap.metrics.evictions}</span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">Events</TextField>
          <span className="font-mono text-lg font-semibold text-[var(--ink-primary)] tabular-nums">{snap.metrics.eventsPublished}</span>
        </div>
      </div>

      <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] flex items-center justify-between">
          <TextField type="label" size="sm" as="span">
            System Trace Log
          </TextField>
          <TextField type="small" as="span">
            {snap.trace.length} entries
          </TextField>
        </div>
        <div className="max-h-36 overflow-y-auto divide-y divide-[var(--border-subtle)] font-mono text-[11px]">
          {snap.trace.slice(0, 10).map((t) => (
            <div key={t.id} className="px-3.5 py-1.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5">
              <span className="font-semibold text-[var(--ink-subtle)] shrink-0 sm:w-20">{t.layer}</span>
              <span className={`${EVENT_TONE_CLASS[t.tone]} break-words`}>{t.detail}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
