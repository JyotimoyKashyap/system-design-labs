export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'FATAL';
export type FormatterType = 'TEXT' | 'JSON';
export type EventTone = 'neutral' | 'success' | 'warning' | 'error';

export const LOG_LEVEL_SEVERITY: Record<LogLevel, number> = {
  DEBUG: 1,
  INFO: 2,
  WARN: 3,
  ERROR: 4,
  FATAL: 5,
};

export const ALL_LOG_LEVELS: LogLevel[] = ['DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL'];

export interface LogMessage {
  id: number;
  timestamp: string;
  level: LogLevel;
  threadName: string;
  loggerName: string;
  message: string;
}

export interface LoggerInstanceView {
  name: string;
  instanceId: string;
  minLevel: LogLevel;
  lookupCount: number;
}

export interface SinkLine {
  id: number;
  level: LogLevel;
  formatted: string;
  raw: LogMessage;
}

export interface PipelineTrace {
  id: number;
  stage: 'FILTER' | 'FLYWEIGHT' | 'QUEUE' | 'SINK';
  detail: string;
  tone: EventTone;
}

export interface LoggingSnapshot {
  loggers: LoggerInstanceView[];
  formatter: FormatterType;
  queueCapacity: number;
  queue: LogMessage[];
  consoleEnabled: boolean;
  fileEnabled: boolean;
  consoleLines: SinkLine[];
  fileLines: SinkLine[];
  trace: PipelineTrace[];
  metrics: {
    emitted: number;
    fastDropped: number;
    queueDropped: number;
    written: number;
  };
}

export function formatLogMessage(msg: LogMessage, formatter: FormatterType): string {
  if (formatter === 'JSON') {
    return JSON.stringify({
      ts: msg.timestamp,
      level: msg.level,
      thread: msg.threadName,
      logger: msg.loggerName,
      msg: msg.message,
    });
  }
  return `[${msg.timestamp}] [${msg.level.padEnd(5, ' ')}] [${msg.threadName}] ${msg.loggerName} — ${msg.message}`;
}

export interface LoggingEngineOptions {
  queueCapacity?: number;
  rootLevel?: LogLevel;
}

const DEFAULT_QUEUE_CAPACITY = 5;
const MAX_SINK_LINES = 24;
const MAX_TRACE = 32;

export class LoggingFrameworkEngine {
  private registry = new Map<string, LoggerInstanceView>();
  private queue: LogMessage[] = [];
  private readonly queueCapacity: number;
  private formatter: FormatterType = 'TEXT';
  private consoleEnabled = true;
  private fileEnabled = true;

  private consoleRaw: LogMessage[] = [];
  private fileRaw: LogMessage[] = [];
  private trace: PipelineTrace[] = [];

  private emitted = 0;
  private fastDropped = 0;
  private queueDropped = 0;
  private written = 0;

  private loggerSeq = 1;
  private msgSeq = 1;
  private threadSeq = 1;
  private traceSeq = 1;

  constructor(options: LoggingEngineOptions = {}) {
    this.queueCapacity = Math.max(2, options.queueCapacity ?? DEFAULT_QUEUE_CAPACITY);
    const rootLevel = options.rootLevel ?? 'INFO';

    this.registerLogger('OrderService', rootLevel);
    this.registerLogger('PaymentService', 'WARN');
    this.registerLogger('AuthService', rootLevel);
    this.addTrace('FLYWEIGHT', 'Initialized LoggerFactory cache with 3 named loggers', 'neutral');
  }

  private registerLogger(name: string, minLevel: LogLevel): LoggerInstanceView {
    const existing = this.registry.get(name);
    if (existing) {
      existing.lookupCount += 1;
      return existing;
    }
    const view: LoggerInstanceView = {
      name,
      instanceId: `L-0${this.loggerSeq++}`,
      minLevel,
      lookupCount: 1,
    };
    this.registry.set(name, view);
    return view;
  }

  private addTrace(stage: PipelineTrace['stage'], detail: string, tone: EventTone = 'neutral') {
    this.trace.unshift({ id: this.traceSeq++, stage, detail, tone });
    if (this.trace.length > MAX_TRACE) this.trace.length = MAX_TRACE;
  }

  private formatTimestamp(): string {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    const ms = String(d.getMilliseconds()).padStart(3, '0');
    return `${hh}:${mm}:${ss}.${ms}`;
  }

  getLogger(name: string): LoggerInstanceView {
    const existed = this.registry.has(name);
    const logger = this.registerLogger(name, 'INFO');
    this.addTrace(
      'FLYWEIGHT',
      existed
        ? `getLogger("${name}") → reused cached instance ${logger.instanceId} (hits: ${logger.lookupCount})`
        : `getLogger("${name}") → created & cached ${logger.instanceId}`,
      existed ? 'success' : 'neutral',
    );
    return { ...logger };
  }

  setLoggerLevel(name: string, level: LogLevel): LoggingSnapshot {
    const logger = this.registry.get(name);
    if (!logger) throw new Error(`Unknown logger: ${name}`);
    const prev = logger.minLevel;
    logger.minLevel = level;
    this.addTrace(
      'FILTER',
      `Runtime override: ${name}.minLevel ${prev} → ${level} (no restart)`,
      'neutral',
    );
    return this.getSnapshot();
  }

  setFormatter(formatter: FormatterType): LoggingSnapshot {
    this.formatter = formatter;
    this.addTrace('SINK', `Swapped LogFormatter strategy to ${formatter}`, 'neutral');
    return this.getSnapshot();
  }

  toggleSink(sink: 'console' | 'file'): LoggingSnapshot {
    if (sink === 'console') {
      this.consoleEnabled = !this.consoleEnabled;
      this.addTrace('SINK', `ConsoleAppender ${this.consoleEnabled ? 'ENABLED' : 'DISABLED'}`, 'neutral');
    } else {
      this.fileEnabled = !this.fileEnabled;
      this.addTrace('SINK', `FileAppender ${this.fileEnabled ? 'ENABLED' : 'DISABLED'}`, 'neutral');
    }
    return this.getSnapshot();
  }

  log(loggerName: string, level: LogLevel, rawMessage: string): {
    status: 'ENQUEUED' | 'FAST_DROPPED' | 'QUEUE_DROPPED';
    snapshot: LoggingSnapshot;
  } {
    const logger = this.registry.get(loggerName) ?? this.registerLogger(loggerName, 'INFO');
    const message = rawMessage.trim() || `${level} event from ${logger.name}`;
    this.emitted += 1;

    // O(1) fast-path ordinal comparison BEFORE allocating LogMessage
    if (LOG_LEVEL_SEVERITY[level] < LOG_LEVEL_SEVERITY[logger.minLevel]) {
      this.fastDropped += 1;
      this.addTrace(
        'FILTER',
        `FAST DROP · ${logger.name}.${level} < minLevel(${logger.minLevel}) — 0 allocations`,
        'warning',
      );
      return { status: 'FAST_DROPPED', snapshot: this.getSnapshot() };
    }

    const threadName = `http-${(this.threadSeq++ % 4) + 1}`;
    const record: LogMessage = {
      id: this.msgSeq++,
      timestamp: this.formatTimestamp(),
      level,
      threadName,
      loggerName: logger.name,
      message,
    };

    // Non-blocking offer() into bounded ArrayBlockingQueue
    if (this.queue.length >= this.queueCapacity) {
      this.queueDropped += 1;
      this.addTrace(
        'QUEUE',
        `DROPPED (BACKPRESSURE) · AsyncAppender queue full (${this.queueCapacity}/${this.queueCapacity}): "${message}"`,
        'error',
      );
      return { status: 'QUEUE_DROPPED', snapshot: this.getSnapshot() };
    }

    this.queue.push(record);
    this.addTrace(
      'QUEUE',
      `offer() OK [${this.queue.length}/${this.queueCapacity}] · ${logger.name}.${level} "${message}"`,
      'success',
    );
    return { status: 'ENQUEUED', snapshot: this.getSnapshot() };
  }

  blast(loggerName: string, level: LogLevel, count = 6): LoggingSnapshot {
    for (let i = 1; i <= count; i++) {
      this.log(loggerName, level, `Burst request #${i}`);
    }
    return this.getSnapshot();
  }

  /**
   * Simulates the background AsyncWorker daemon polling one log event and writing to enabled sinks.
   */
  consumeNext(): LoggingSnapshot {
    const next = this.queue.shift();
    if (!next) {
      this.addTrace('SINK', 'Worker polled empty queue — idle', 'neutral');
      return this.getSnapshot();
    }
    this.writeToSinks(next);
    this.addTrace(
      'SINK',
      `Worker flushed #${next.id} (${next.level}) to ${this.activeSinkLabel()}`,
      'success',
    );
    return this.getSnapshot();
  }

  /**
   * Graceful shutdown drain: flushes all remaining queued logs sequentially into sinks.
   */
  drainAll(): LoggingSnapshot {
    const count = this.queue.length;
    if (count === 0) {
      this.addTrace('SINK', 'Queue already empty — nothing to drain', 'neutral');
      return this.getSnapshot();
    }
    while (this.queue.length > 0) {
      const next = this.queue.shift()!;
      this.writeToSinks(next);
    }
    this.addTrace(
      'SINK',
      `Graceful drain flushed ${count} log(s) to ${this.activeSinkLabel()}`,
      'success',
    );
    return this.getSnapshot();
  }

  private activeSinkLabel(): string {
    if (this.consoleEnabled && this.fileEnabled) return 'Console + File';
    if (this.consoleEnabled) return 'Console';
    if (this.fileEnabled) return 'File';
    return 'no enabled sinks';
  }

  private writeToSinks(msg: LogMessage) {
    this.written += 1;
    if (this.consoleEnabled) {
      this.consoleRaw.unshift(msg);
      if (this.consoleRaw.length > MAX_SINK_LINES) this.consoleRaw.length = MAX_SINK_LINES;
    }
    if (this.fileEnabled) {
      this.fileRaw.unshift(msg);
      if (this.fileRaw.length > MAX_SINK_LINES) this.fileRaw.length = MAX_SINK_LINES;
    }
  }

  getSnapshot(): LoggingSnapshot {
    const toLines = (raw: LogMessage[]): SinkLine[] =>
      raw.map((m) => ({
        id: m.id,
        level: m.level,
        formatted: formatLogMessage(m, this.formatter),
        raw: { ...m },
      }));

    return {
      loggers: Array.from(this.registry.values()).map((l) => ({ ...l })),
      formatter: this.formatter,
      queueCapacity: this.queueCapacity,
      queue: this.queue.map((m) => ({ ...m })),
      consoleEnabled: this.consoleEnabled,
      fileEnabled: this.fileEnabled,
      consoleLines: toLines(this.consoleRaw),
      fileLines: toLines(this.fileRaw),
      trace: this.trace.map((t) => ({ ...t })),
      metrics: {
        emitted: this.emitted,
        fastDropped: this.fastDropped,
        queueDropped: this.queueDropped,
        written: this.written,
      },
    };
  }
}
