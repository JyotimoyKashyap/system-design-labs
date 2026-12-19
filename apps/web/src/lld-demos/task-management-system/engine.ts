export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE';
export type EventTone = 'neutral' | 'success' | 'warning' | 'error';

export type DomainEventName =
  | 'TASK_ASSIGNEE_CHANGED'
  | 'TASK_STATUS_CHANGED'
  | 'TASK_CREATED';

export interface DomainEvent {
  id: number;
  entityId: string;
  eventName: DomainEventName;
  oldValue: string;
  newValue: string;
  timestamp: number;
}

export interface TaskRecord {
  id: string;
  title: string;
  status: TaskStatus;
  assignee: string | null;
  modifiedSeq: number;
}

export interface UpdateTaskRequest {
  id: string;
  status?: TaskStatus;
  assignee?: string | null;
  title?: string;
}

export interface SubscriberConfig {
  id: 'email' | 'audit' | 'webhook';
  label: string;
  registered: boolean;
  simulateFailure: boolean;
  deliveredCount: number;
  failedCount: number;
}

export interface DeliveryLogEntry {
  id: number;
  subscriberLabel: string;
  eventName: DomainEventName;
  entityId: string;
  detail: string;
  ok: boolean;
  timestamp: number;
}

export interface SystemTraceEntry {
  id: number;
  layer: 'SERVICE' | 'CACHE' | 'DB' | 'PUBLISHER';
  detail: string;
  tone: EventTone;
}

export interface TaskSystemSnapshot {
  tasks: TaskRecord[];
  cacheCapacity: number;
  cacheOrder: string[]; // MRU (head) -> LRU (tail)
  cacheEvictionCandidate: string | null;
  lastLookup: { id: string; outcome: 'HIT' | 'MISS' | 'NOT_FOUND' } | null;
  subscribers: SubscriberConfig[];
  deliveries: DeliveryLogEntry[];
  trace: SystemTraceEntry[];
  metrics: {
    totalTasks: number;
    cacheHits: number;
    cacheMisses: number;
    evictions: number;
    eventsPublished: number;
  };
}

export const DEMO_USERS = ['alice', 'bob', 'priya'] as const;
const MAX_TRACE = 40;
const MAX_DELIVERIES = 24;

export interface TaskSystemOptions {
  cacheCapacity?: number;
  seedTasks?: boolean;
}

export class TaskManagementEngine {
  private db = new Map<string, TaskRecord>();
  private cacheOrder: string[] = []; // MRU index 0 -> LRU last
  private cacheCapacity: number;

  private subscribers: SubscriberConfig[] = [
    { id: 'email', label: 'EmailNotifier', registered: true, simulateFailure: false, deliveredCount: 0, failedCount: 0 },
    { id: 'audit', label: 'AuditNotifier', registered: true, simulateFailure: false, deliveredCount: 0, failedCount: 0 },
    { id: 'webhook', label: 'FaultyWebhook', registered: true, simulateFailure: true, deliveredCount: 0, failedCount: 0 },
  ];

  private deliveries: DeliveryLogEntry[] = [];
  private trace: SystemTraceEntry[] = [];

  private cacheHits = 0;
  private cacheMisses = 0;
  private evictions = 0;
  private eventsPublished = 0;
  private lastLookup: TaskSystemSnapshot['lastLookup'] = null;

  private taskSeq = 101;
  private modSeq = 1;
  private eventSeq = 1;
  private deliverySeq = 1;
  private traceSeq = 1;

  constructor(options: TaskSystemOptions = {}) {
    this.cacheCapacity = Math.max(2, Math.min(4, options.cacheCapacity ?? 2));
    if (options.seedTasks !== false) {
      this.saveTask('Design API Gateway', 'alice', 'IN_PROGRESS', true);
      this.saveTask('Write LRU Unit Tests', 'bob', 'TODO', true);
      this.saveTask('Set up CI Pipeline', 'priya', 'DONE', true);
      // Clear noise from initial seed logs? Keep one concise seed entry for clarity.
      this.deliveries = [];
      this.trace = [];
      this.eventsPublished = 0;
      this.evictions = 0;
      for (const s of this.subscribers) {
        s.deliveredCount = 0;
        s.failedCount = 0;
      }
      this.addTrace('DB', 'Seeded 3 tasks in InMemoryTaskDao; LRU cache holds 2 hot entries', 'neutral');
    }
  }

  private addTrace(layer: SystemTraceEntry['layer'], detail: string, tone: EventTone = 'neutral') {
    this.trace.unshift({ id: this.traceSeq++, layer, detail, tone });
    if (this.trace.length > MAX_TRACE) this.trace.length = MAX_TRACE;
  }

  private cachePut(id: string) {
    const existingIdx = this.cacheOrder.indexOf(id);
    if (existingIdx !== -1) {
      this.cacheOrder.splice(existingIdx, 1);
      this.cacheOrder.unshift(id);
      return;
    }
    if (this.cacheOrder.length >= this.cacheCapacity) {
      const evicted = this.cacheOrder.pop();
      if (evicted) {
        this.evictions += 1;
        this.addTrace('CACHE', `LRU evicted ${evicted} (capacity ${this.cacheCapacity})`, 'warning');
      }
    }
    this.cacheOrder.unshift(id);
  }

  private cachePromote(id: string) {
    const idx = this.cacheOrder.indexOf(id);
    if (idx === -1) return;
    this.cacheOrder.splice(idx, 1);
    this.cacheOrder.unshift(id);
  }

  private cacheRemove(id: string) {
    this.cacheOrder = this.cacheOrder.filter((k) => k !== id);
  }

  private publishEvent(event: DomainEvent) {
    this.eventsPublished += 1;
    const activeSubs = this.subscribers.filter((s) => s.registered);
    for (const sub of activeSubs) {
      if (sub.simulateFailure) {
        sub.failedCount += 1;
        this.deliveries.unshift({
          id: this.deliverySeq++,
          subscriberLabel: sub.label,
          eventName: event.eventName,
          entityId: event.entityId,
          detail: 'Simulated webhook timeout (isolated — other subscribers unaffected)',
          ok: false,
          timestamp: event.timestamp,
        });
      } else {
        sub.deliveredCount += 1;
        this.deliveries.unshift({
          id: this.deliverySeq++,
          subscriberLabel: sub.label,
          eventName: event.eventName,
          entityId: event.entityId,
          detail: `${event.oldValue} → ${event.newValue}`,
          ok: true,
          timestamp: event.timestamp,
        });
      }
    }
    if (this.deliveries.length > MAX_DELIVERIES) {
      this.deliveries.length = MAX_DELIVERIES;
    }
    this.addTrace(
      'PUBLISHER',
      `Broadcast ${event.eventName} (${event.entityId}) to ${activeSubs.length} subscriber(s)`,
      'success',
    );
  }

  // --- Public Service / Repository Operations ---

  saveTask(
    rawTitle: string,
    assignee: string | null = null,
    status: TaskStatus = 'TODO',
    silent = false,
  ): TaskRecord {
    const title = rawTitle.trim();
    if (!title) {
      throw new Error('Task title cannot be empty.');
    }
    const id = `T-${this.taskSeq++}`;
    const record: TaskRecord = {
      id,
      title,
      status,
      assignee,
      modifiedSeq: this.modSeq++,
    };

    // Write-Through: persist in DAO singleton + insert into LRU cache
    this.db.set(id, { ...record });
    this.cachePut(id);

    if (!silent) {
      this.addTrace('DB', `Saved ${id} "${title}" in InMemoryTaskDao`, 'success');
      this.publishEvent({
        id: this.eventSeq++,
        entityId: id,
        eventName: 'TASK_CREATED',
        oldValue: 'None',
        newValue: `${status}${assignee ? ` (${assignee})` : ''}`,
        timestamp: Date.now(),
      });
    }
    return { ...record };
  }

  /**
   * Cache-Aside Read: check LRU cache first; on miss, fetch from InMemoryTaskDao and backfill.
   */
  getTask(id: string): { task: TaskRecord | null; cacheHit: boolean } {
    if (!this.db.has(id)) {
      this.lastLookup = { id, outcome: 'NOT_FOUND' };
      this.addTrace('DB', `getTask(${id}) → not found`, 'error');
      return { task: null, cacheHit: false };
    }

    const inCache = this.cacheOrder.includes(id);
    if (inCache) {
      this.cacheHits += 1;
      this.cachePromote(id);
      this.lastLookup = { id, outcome: 'HIT' };
      this.addTrace('CACHE', `GET ${id} → HIT (promoted to LRU HEAD)`, 'success');
      return { task: { ...this.db.get(id)! }, cacheHit: true };
    }

    this.cacheMisses += 1;
    this.cachePut(id);
    this.lastLookup = { id, outcome: 'MISS' };
    this.addTrace('CACHE', `GET ${id} → MISS (loaded from InMemoryTaskDao & backfilled)`, 'warning');
    return { task: { ...this.db.get(id)! }, cacheHit: false };
  }

  /**
   * Accepts an atomic UpdateTaskRequest DTO, applies domain mutations, persists Write-Through,
   * and flushes uncommitted Aggregate Root domain events to EventPublisher.
   */
  updateTask(request: UpdateTaskRequest): TaskRecord {
    const existing = this.db.get(request.id);
    if (!existing) {
      throw new Error(`Task not found: ${request.id}`);
    }

    const uncommittedEvents: DomainEvent[] = [];
    const now = Date.now();

    if (request.title !== undefined && request.title.trim() && request.title.trim() !== existing.title) {
      existing.title = request.title.trim();
    }

    if (request.status !== undefined && request.status !== existing.status) {
      uncommittedEvents.push({
        id: this.eventSeq++,
        entityId: existing.id,
        eventName: 'TASK_STATUS_CHANGED',
        oldValue: existing.status,
        newValue: request.status,
        timestamp: now,
      });
      existing.status = request.status;
    }

    if (request.assignee !== undefined && request.assignee !== existing.assignee) {
      uncommittedEvents.push({
        id: this.eventSeq++,
        entityId: existing.id,
        eventName: 'TASK_ASSIGNEE_CHANGED',
        oldValue: existing.assignee ?? 'unassigned',
        newValue: request.assignee ?? 'unassigned',
        timestamp: now,
      });
      existing.assignee = request.assignee;
    }

    existing.modifiedSeq = this.modSeq++;
    // Write-Through update to DB and cache
    this.db.set(existing.id, { ...existing });
    this.cachePut(existing.id);

    this.addTrace('SERVICE', `updateTask(${existing.id}) committed via Write-Through`, 'neutral');
    for (const ev of uncommittedEvents) {
      this.publishEvent(ev);
    }

    return { ...existing };
  }

  deleteTask(id: string): boolean {
    if (!this.db.has(id)) return false;
    this.cacheRemove(id);
    this.db.delete(id);
    if (this.lastLookup?.id === id) this.lastLookup = null;
    this.addTrace('DB', `Deleted ${id} from InMemoryTaskDao & invalidated cache`, 'error');
    return true;
  }

  setCacheCapacity(cap: number): TaskSystemSnapshot {
    const next = Math.max(2, Math.min(4, Math.round(cap)));
    this.cacheCapacity = next;
    while (this.cacheOrder.length > this.cacheCapacity) {
      const evicted = this.cacheOrder.pop();
      if (evicted) {
        this.evictions += 1;
        this.addTrace('CACHE', `LRU evicted ${evicted} after capacity change to ${next}`, 'warning');
      }
    }
    this.addTrace('CACHE', `Cache capacity updated to ${next}`, 'neutral');
    return this.getSnapshot();
  }

  /**
   * Simulates CopyOnWriteArrayList.addIfAbsent() deduplication on DefaultEventPublisher.
   */
  registerSubscriber(id: SubscriberConfig['id']): { added: boolean; snapshot: TaskSystemSnapshot } {
    const sub = this.subscribers.find((s) => s.id === id);
    if (!sub) return { added: false, snapshot: this.getSnapshot() };
    if (sub.registered) {
      this.addTrace('PUBLISHER', `WARNING: ${sub.label} is already registered (addIfAbsent prevented duplicate)`, 'warning');
      return { added: false, snapshot: this.getSnapshot() };
    }
    sub.registered = true;
    this.addTrace('PUBLISHER', `Registered subscriber ${sub.label}`, 'success');
    return { added: true, snapshot: this.getSnapshot() };
  }

  toggleSubscriber(id: SubscriberConfig['id']): TaskSystemSnapshot {
    const sub = this.subscribers.find((s) => s.id === id);
    if (!sub) return this.getSnapshot();
    sub.registered = !sub.registered;
    this.addTrace(
      'PUBLISHER',
      sub.registered ? `Registered ${sub.label}` : `Unsubscribed ${sub.label}`,
      sub.registered ? 'success' : 'neutral',
    );
    return this.getSnapshot();
  }

  toggleSubscriberFailure(id: SubscriberConfig['id']): TaskSystemSnapshot {
    const sub = this.subscribers.find((s) => s.id === id);
    if (!sub) return this.getSnapshot();
    sub.simulateFailure = !sub.simulateFailure;
    this.addTrace(
      'PUBLISHER',
      `${sub.label} failure injection ${sub.simulateFailure ? 'ENABLED' : 'DISABLED'}`,
      sub.simulateFailure ? 'warning' : 'neutral',
    );
    return this.getSnapshot();
  }

  getSnapshot(): TaskSystemSnapshot {
    return {
      tasks: Array.from(this.db.values()).map((t) => ({ ...t })),
      cacheCapacity: this.cacheCapacity,
      cacheOrder: [...this.cacheOrder],
      cacheEvictionCandidate:
        this.cacheOrder.length >= this.cacheCapacity
          ? this.cacheOrder[this.cacheOrder.length - 1]
          : null,
      lastLookup: this.lastLookup ? { ...this.lastLookup } : null,
      subscribers: this.subscribers.map((s) => ({ ...s })),
      deliveries: this.deliveries.map((d) => ({ ...d })),
      trace: this.trace.map((t) => ({ ...t })),
      metrics: {
        totalTasks: this.db.size,
        cacheHits: this.cacheHits,
        cacheMisses: this.cacheMisses,
        evictions: this.evictions,
        eventsPublished: this.eventsPublished,
      },
    };
  }
}
