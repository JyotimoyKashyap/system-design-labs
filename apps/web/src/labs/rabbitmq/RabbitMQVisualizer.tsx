import { useState, useEffect, useRef } from 'react';
import { Broker, type Message } from './simulation/Broker';
import { Producer } from './simulation/Producer';
import { Consumer } from './simulation/Consumer';
import { QueueView } from './components/QueueView';
import { Plus, Minus, Server, Settings, Activity, Play, RotateCcw, Loader2 } from 'lucide-react';
import { Badge, Button, Panel, tagVariants } from '@repo/ui';

export default function RabbitMQVisualizer() {
  const brokerRef = useRef<Broker>(new Broker());
  const broker = brokerRef.current;
  
  const [queue, setQueue] = useState<Message[]>([]);
  const [processedCount, setProcessedCount] = useState(0);
  const [producerCount, setProducerCount] = useState(0);
  const [consumerCount, setConsumerCount] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  
  const producersRef = useRef<Producer[]>([]);
  const consumersRef = useRef<Consumer[]>([]);
  
  const [, setTick] = useState(0);

  useEffect(() => {
    broker.onStateChange = () => {
      setQueue([...broker.queue]);
      setProcessedCount(broker.processedCount);
      setTick(t => t + 1);
    };

    return () => {
      producersRef.current.forEach(p => p.stop());
      consumersRef.current.forEach(c => c.stop());
    };
  }, [broker]);

  const handleStart = () => {
    if (producersRef.current.length === 0 && consumersRef.current.length === 0) {
      const p = new Producer(`P-1`, broker);
      producersRef.current.push(p);
      setProducerCount(1);
      p.start();

      const c1 = new Consumer(`C-1`, broker);
      c1.onStateChange = () => setTick(t => t + 1);
      consumersRef.current.push(c1);
      c1.start();

      const c2 = new Consumer(`C-2`, broker);
      c2.onStateChange = () => setTick(t => t + 1);
      consumersRef.current.push(c2);
      c2.start();
      
      setConsumerCount(2);
    } else {
      producersRef.current.forEach(p => p.start());
      consumersRef.current.forEach(c => c.start());
    }
    setIsRunning(true);
  };

  const handleReset = () => {
    producersRef.current.forEach(p => p.stop());
    consumersRef.current.forEach(c => c.stop());
    producersRef.current = [];
    consumersRef.current = [];
    broker.reset();
    setProducerCount(0);
    setConsumerCount(0);
    setIsRunning(false);
    setQueue([]);
    setProcessedCount(0);
    setTick(t => t + 1);
  };

  const handleAddProducer = () => {
    const p = new Producer(`P-${producersRef.current.length + 1}`, broker);
    producersRef.current.push(p);
    if (isRunning) p.start();
    setProducerCount(producersRef.current.length);
  };

  const handleRemoveProducer = () => {
    if (producersRef.current.length === 0) return;
    const p = producersRef.current.pop();
    p?.stop();
    setProducerCount(producersRef.current.length);
  };

  const handleAddConsumer = () => {
    const c = new Consumer(`C-${consumersRef.current.length + 1}`, broker);
    c.onStateChange = () => setTick(t => t + 1);
    consumersRef.current.push(c);
    if (isRunning) c.start();
    setConsumerCount(consumersRef.current.length);
  };

  const handleRemoveConsumer = () => {
    if (consumersRef.current.length === 0) return;
    const c = consumersRef.current.pop();
    c?.stop();
    setConsumerCount(consumersRef.current.length);
  };

  return (
    <div className="h-full w-full bg-[var(--bg-canvas)] text-[var(--ink-primary)] flex flex-col font-sans selection:bg-orange-200 selection:text-orange-900 overflow-y-auto lg:overflow-hidden">
      
      {/* Top Banner & Telemetry */}
      <div className="p-4 sm:p-6 border-b-2 border-[var(--border-color)] bg-[var(--bg-surface)] flex flex-col md:flex-row justify-between md:items-center gap-4 shrink-0 shadow-sm">
        <div>
          <Badge variant="purple" size="xs" className="mb-2">
            Message Brokers &amp; Work Queues
          </Badge>
          <h2 className="text-xl sm:text-2xl font-silkscreen not-italic text-[var(--ink-primary)] tracking-tight">
            RabbitMQ Competing Consumers
          </h2>
          <p className="text-[var(--ink-muted)] text-xs sm:text-sm font-medium mt-1">
            Asynchronous task queue with round-robin dispatch. Scale workers up or down to clear backlogs.
          </p>
        </div>

        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex gap-2">
            <Button onClick={handleStart} variant="primary" size="sm" disabled={isRunning}>
              {isRunning ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
              {isRunning ? 'Running' : 'Start Simulation'}
            </Button>
            <Button onClick={handleReset} variant="secondary" size="sm">
              <RotateCcw size={15} /> Reset
            </Button>
          </div>

          <Panel variant="muted" className="flex items-center gap-4 font-mono text-xs px-3 py-1.5 shadow-[var(--shadow-sm)]">
            <div>Processed: <strong className="text-[var(--ink-primary)] text-sm">{processedCount}</strong></div>
            <div className="w-px h-4 bg-[var(--border-muted)]"></div>
            <div>Queue Depth: <strong className={queue.length > 15 ? 'text-rose-600 dark:text-rose-400 text-sm' : 'text-[var(--ink-primary)] text-sm'}>{queue.length}</strong></div>
          </Panel>
        </div>
      </div>

      {/* Main Simulation View: 3 Columns (Producers -> Queue -> Consumers) */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-[480px]">
        
        {/* Left Column: Producers */}
        <div className="w-full lg:w-1/4 lg:min-w-[280px] shrink-0 flex flex-col p-4 sm:p-6 border-b-2 lg:border-b-0 lg:border-r-2 border-[var(--border-color)] bg-[var(--bg-canvas)]">
          <div className="flex justify-between items-center border-b-2 border-[var(--border-muted)] pb-3 mb-4 gap-2">
            <h3 className="text-sm sm:text-base font-bold font-mono flex items-center gap-2 text-[var(--ink-primary)]">
              <Server size={18}/> Producers ({producerCount})
            </h3>
            <div className="flex gap-1.5 shrink-0">
              <Button onClick={handleRemoveProducer} variant="secondary" size="xs" disabled={producerCount === 0}>
                <Minus size={14}/>
              </Button>
              <Button onClick={handleAddProducer} size="xs">
                <Plus size={14}/>
              </Button>
            </div>
          </div>
          
          <div className="flex-1 overflow-y-auto flex flex-col gap-2.5 max-h-[300px] lg:max-h-none pr-1">
            {producersRef.current.map(p => (
              <Panel key={p.id} variant="default" className="p-3 flex justify-between items-center shadow-[var(--shadow-sm)]">
                <span className="font-mono font-bold text-xs text-[var(--ink-primary)]">{p.id}</span>
                <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 flex items-center gap-1 font-bold">
                  <Activity size={12} className="animate-pulse text-emerald-500"/> Publishing
                </span>
              </Panel>
            ))}
            {producerCount === 0 && (
              <p className="text-[var(--ink-subtle)] text-xs italic text-center py-6 font-mono">
                No active producers.
              </p>
            )}
          </div>
        </div>

        {/* Center: The Queue */}
        <div className="flex-1 flex flex-col justify-center relative min-h-[260px] lg:min-h-0 overflow-hidden bg-[var(--bg-surface)] p-4 sm:p-8 border-b-2 lg:border-b-0">
          <h4 className="absolute top-4 left-1/2 -translate-x-1/2 font-mono text-xs font-bold text-[var(--ink-subtle)] tracking-widest uppercase">
            RabbitMQ FIFO Exchange
          </h4>
          <QueueView queue={queue} />
        </div>

        {/* Right: Consumers */}
        <div className="w-full lg:w-1/4 lg:min-w-[280px] shrink-0 flex flex-col p-4 sm:p-6 border-[var(--border-color)] lg:border-l-2 bg-[var(--bg-canvas)]">
          <div className="flex justify-between items-center border-b-2 border-[var(--border-muted)] pb-3 mb-4 gap-2">
            <h3 className="text-sm sm:text-base font-bold font-mono flex items-center gap-2 text-[var(--ink-primary)]">
              <Settings size={18}/> Consumers ({consumerCount})
            </h3>
            <div className="flex gap-1.5 shrink-0">
              <Button onClick={handleRemoveConsumer} variant="secondary" size="xs" disabled={consumerCount === 0}>
                <Minus size={14}/>
              </Button>
              <Button onClick={handleAddConsumer} variant="primary" size="xs">
                <Plus size={14}/>
              </Button>
            </div>
          </div>
          
          <div className="flex-1 overflow-y-auto flex flex-col gap-2.5 max-h-[300px] lg:max-h-none pr-1">
            {consumersRef.current.map(c => (
              <Panel
                key={c.id}
                variant={c.processingMessage ? 'callout' : 'default'}
                className="p-3 flex flex-col gap-2 transition-all duration-300 shadow-[var(--shadow-sm)]"
              >
                <div className="flex justify-between items-center">
                  <span className="font-mono font-bold text-xs text-[var(--ink-primary)]">{c.id}</span>
                  <span className={tagVariants({ variant: c.processingMessage ? 'active' : 'default', className: 'text-[9px] tracking-wider' })}>
                    {c.processingMessage ? 'WORKING' : 'IDLE'}
                  </span>
                </div>
                {c.processingMessage && (
                  <div className="text-xs font-mono text-[var(--ink-primary)] bg-[var(--bg-surface)] border border-[var(--border-color)] p-1.5 text-center">
                    Processing: <span className="font-bold text-orange-600 dark:text-orange-400">MSG-{c.processingMessage.id}</span>
                  </div>
                )}
              </Panel>
            ))}
            {consumerCount === 0 && (
              <p className="text-[var(--ink-subtle)] text-xs italic text-center py-6 font-mono">
                No active consumers. Queue will back up!
              </p>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
