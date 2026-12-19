import { useEffect, useMemo, useRef, useState } from 'react';
import {
  badgeVariants,
  buttonVariants,
  metricPanelVariants,
  panelVariants,
  tagVariants,
  TextField,
} from '@repo/ui';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Minus,
  Package,
  Plus,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShoppingCart,
  Smartphone,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { LldDemoComponentProps } from '../../components/LldDemoShell';
import {
  InvalidTransitionError,
  MAX_ITEMS_PER_SESSION,
  MERCHANT_UPI_ID,
  PAYMENT_TTL_MS,
  VendingMachineEngine,
  generateQrMatrix,
  type EventTone,
  type MachineStateName,
  type Slot,
} from './engine';

const FSM_FLOW: MachineStateName[] = ['IDLE', 'ITEM_SELECTED', 'PAYMENT', 'DISPENSING'];

const STATE_BADGE_VARIANT: Record<MachineStateName, 'outline' | 'secondary' | 'amber' | 'success' | 'destructive'> = {
  IDLE: 'outline',
  ITEM_SELECTED: 'secondary',
  PAYMENT: 'amber',
  DISPENSING: 'success',
  MAINTENANCE: 'destructive',
};

const EVENT_TONE_CLASS: Record<EventTone, string> = {
  neutral: 'text-[var(--ink-secondary)]',
  success: 'text-[var(--brand-emerald)]',
  warning: 'text-[#8c6409] dark:text-[#e3b962]',
  error: 'text-[var(--brand-rose)]',
};

function UpiQrCode({ value }: { value: string }) {
  const matrix = useMemo(() => generateQrMatrix(value), [value]);
  const size = matrix.length;
  const quietZone = 2;
  const total = size + quietZone * 2;

  return (
    <div className="bg-white border border-[var(--border-strong)] p-2.5 inline-flex flex-col items-center shrink-0">
      <svg
        viewBox={`0 0 ${total} ${total}`}
        className="w-36 h-36 sm:w-40 sm:h-40 block"
        role="img"
        aria-label="Simulated UPI QR code"
        shapeRendering="crispEdges"
      >
        <rect x={0} y={0} width={total} height={total} fill="#ffffff" />
        {matrix.map((row, r) =>
          row.map((cell, c) =>
            cell ? (
              <rect
                key={`${r}-${c}`}
                x={c + quietZone}
                y={r + quietZone}
                width={1}
                height={1}
                fill="#181817"
              />
            ) : null,
          ),
        )}
      </svg>
      <div className="mt-1.5 w-full pt-1.5 border-t border-[#dcd9ce] flex items-center justify-between gap-2 font-mono text-[9px] uppercase tracking-wider text-[#5e5d58]">
        <span>UPI QR</span>
        <span>Demo Only</span>
      </div>
    </div>
  );
}

export default function VendingMachineDemo({ onStatus }: LldDemoComponentProps) {
  const engineRef = useRef<VendingMachineEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new VendingMachineEngine();
  }
  const engine = engineRef.current;

  const [snap, setSnap] = useState(() => engine.getSnapshot());
  const [nowMs, setNowMs] = useState(() => Date.now());

  const runAction = (
    fn: () => ReturnType<VendingMachineEngine['getSnapshot']>,
    statusOverride?: { tone: EventTone; message: string },
  ) => {
    try {
      const next = fn();
      setSnap(next);
      setNowMs(Date.now());
      if (statusOverride) {
        onStatus?.(statusOverride);
      } else if (next.events[0]) {
        const latest = next.events[0];
        onStatus?.({
          tone: latest.tone,
          message: `${latest.from} → ${latest.to} · ${latest.detail}`,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      onStatus?.({
        tone: err instanceof InvalidTransitionError ? 'warning' : 'error',
        message: `${err instanceof InvalidTransitionError ? 'InvalidTransitionError' : 'Rejected'} · ${message}`,
      });
    }
  };

  // Live countdown ticker while waiting on UPI QR payment
  useEffect(() => {
    if (snap.state !== 'PAYMENT' || !snap.payment) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (snap.payment && current >= snap.payment.expiresAt) {
        const next = engine.onTimeout(current);
        setSnap(next);
        onStatus?.({
          tone: 'warning',
          message: `TIMEOUT · QR ${snap.payment.qrRef} expired — session closed (try Late Capture below!)`,
        });
      }
    }, 250);
    return () => clearInterval(timer);
  }, [engine, onStatus, snap.payment, snap.state]);

  const remainingSec =
    snap.state === 'PAYMENT' && snap.payment
      ? Math.max(0, Math.ceil((snap.payment.expiresAt - nowMs) / 1000))
      : 0;
  const remainingPct =
    snap.state === 'PAYMENT' && snap.payment
      ? Math.max(0, Math.min(100, ((snap.payment.expiresAt - nowMs) / PAYMENT_TTL_MS) * 100))
      : 0;

  // Group cart line items by slotCode
  const cartSummary = useMemo(() => {
    if (!snap.session) return [];
    const grouped = new Map<string, { slotCode: string; name: string; price: number; count: number }>();
    snap.session.slotCodes.forEach((code, idx) => {
      const item = snap.session!.items[idx];
      const existing = grouped.get(code);
      if (existing) {
        existing.count += 1;
      } else {
        grouped.set(code, { slotCode: code, name: item.name, price: item.price, count: 1 });
      }
    });
    return Array.from(grouped.values());
  }, [snap.session]);

  const countInCart = (slotCode: string) =>
    snap.session ? snap.session.slotCodes.filter((c) => c === slotCode).length : 0;

  const isMaintenance = snap.state === 'MAINTENANCE';
  const canSelect = snap.state === 'IDLE' || snap.state === 'ITEM_SELECTED';

  const renderSlotCard = (slot: Slot) => {
    const selectedQty = countInCart(slot.slotCode);
    const outOfStock = slot.quantity === 0;
    const stockPct = Math.round((slot.quantity / slot.capacity) * 100);
    const isUnavailable = slot.isJammed || outOfStock;

    if (isMaintenance) {
      return (
        <div
          key={slot.slotCode}
          className={panelVariants({
            variant: slot.isJammed ? 'status-error' : outOfStock ? 'status-warning' : 'default',
            className: 'p-3 flex flex-col justify-between gap-2.5',
          })}
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className={tagVariants({ variant: 'default', className: 'px-1.5 py-0 text-[10px]' })}>
                {slot.slotCode}
              </span>
              <span
                className={badgeVariants({
                  variant: slot.isJammed ? 'destructive' : outOfStock ? 'warning' : 'outline',
                  size: 'xs',
                })}
              >
                {slot.isJammed ? 'Jammed' : outOfStock ? 'Empty' : `${slot.quantity}/${slot.capacity}`}
              </span>
            </div>
            <TextField type="subheading" size="sm" as="div" className="text-[var(--ink-primary)] truncate">
              {slot.item.name}
            </TextField>
            <TextField type="small" as="div">
              ₹{slot.item.price} · {slot.item.category}
            </TextField>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              disabled={slot.quantity >= slot.capacity}
              onClick={() => runAction(() => engine.restockSlot(slot.slotCode))}
              className={buttonVariants({ variant: 'secondary', size: 'xs', className: 'flex-1' })}
            >
              Fill
            </button>
            <button
              type="button"
              onClick={() => runAction(() => engine.toggleSlotJam(slot.slotCode))}
              className={buttonVariants({
                variant: slot.isJammed ? 'accent' : 'outline',
                size: 'xs',
                className: 'flex-1',
              })}
            >
              {slot.isJammed ? 'Unjam' : 'Jam'}
            </button>
          </div>
        </div>
      );
    }

    return (
      <button
        key={slot.slotCode}
        type="button"
        disabled={isUnavailable && canSelect}
        onClick={() => runAction(() => engine.selectSlot(slot.slotCode))}
        className={buttonVariants({
          variant: selectedQty > 0 ? 'tonal' : 'default',
          className: `p-3 h-full w-full flex flex-col items-stretch justify-between gap-2 text-left normal-case tracking-normal font-sans font-normal ${
            selectedQty > 0 ? 'border-[var(--accent)]' : ''
          } ${isUnavailable ? 'opacity-60' : ''}`,
        })}
        aria-label={`${slot.slotCode} ${slot.item.name}, ₹${slot.item.price}, ${slot.isJammed ? 'jammed' : `${slot.quantity} in stock`}`}
      >
        <div className="w-full">
          <div className="flex items-center justify-between gap-1.5 mb-1.5">
            <span className={tagVariants({ variant: selectedQty > 0 ? 'active' : 'default', className: 'px-1.5 py-0 text-[10px]' })}>
              {slot.slotCode}
            </span>
            {slot.isJammed ? (
              <span className={badgeVariants({ variant: 'destructive', size: 'xs' })}>
                Jammed
              </span>
            ) : outOfStock ? (
              <span className={badgeVariants({ variant: 'outline', size: 'xs' })}>
                Sold Out
              </span>
            ) : selectedQty > 0 ? (
              <span className={badgeVariants({ variant: 'accent', size: 'xs' })}>
                In Cart ×{selectedQty}
              </span>
            ) : (
              <span className={tagVariants({ variant: 'muted', className: 'px-1.5 py-0 text-[10px]' })}>
                {slot.quantity}/{slot.capacity}
              </span>
            )}
          </div>

          <div className="font-sans font-semibold text-sm text-[var(--ink-primary)] truncate">
            {slot.item.name}
          </div>
          <div className="mt-0.5 flex items-baseline justify-between gap-2">
            <span className="font-mono text-xs font-semibold text-[var(--ink-primary)]">
              ₹{slot.item.price}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-subtle)]">
              {slot.item.category}
            </span>
          </div>
        </div>

        <div className="w-full pt-1">
          <div className="w-full h-1 bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] overflow-hidden">
            <div
              className={`h-full transition-all duration-200 ${
                slot.isJammed
                  ? 'bg-[var(--brand-rose)]'
                  : slot.quantity <= 2
                    ? 'bg-[var(--accent)]'
                    : 'bg-[var(--brand-emerald)]'
              }`}
              style={{ width: `${stockPct}%` }}
            />
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-5">
      {/* 1. LIVE FINITE STATE MACHINE STRIP */}
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <TextField type="label" size="sm" as="span" className="mr-1">
            FSM
          </TextField>
          {FSM_FLOW.map((stateName, idx) => {
            const active = snap.state === stateName;
            return (
              <div key={stateName} className="inline-flex items-center gap-1.5 sm:gap-2">
                <span
                  className={badgeVariants({
                    variant: active ? STATE_BADGE_VARIANT[stateName] : 'outline',
                    size: 'xs',
                    className: active ? 'border-[var(--border-strong)] font-semibold' : 'opacity-65',
                  })}
                >
                  {stateName}
                </span>
                {idx < FSM_FLOW.length - 1 && (
                  <ArrowRight size={11} className="text-[var(--ink-subtle)] shrink-0" aria-hidden="true" />
                )}
              </div>
            );
          })}
          <span className="text-[var(--border-subtle)] mx-0.5" aria-hidden="true">|</span>
          <span
            className={badgeVariants({
              variant: isMaintenance ? 'destructive' : 'outline',
              size: 'xs',
              className: isMaintenance ? 'font-semibold' : 'opacity-65',
            })}
          >
            MAINTENANCE
          </span>
        </div>

        <div className="flex items-center gap-2">
          <TextField type="small" as="span">
            Active State:
          </TextField>
          <span className={badgeVariants({ variant: STATE_BADGE_VARIANT[snap.state], size: 'xs' })}>
            {snap.state}
          </span>
        </div>
      </div>

      {/* 2. MAIN WORKBENCH: SLOT GRID (LEFT) + SMART UPI SCREEN (RIGHT) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Vending Machine Slot Matrix */}
        <div className="lg:col-span-7 space-y-3">
          <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2">
                <Package size={15} className="text-[var(--accent)]" aria-hidden="true" />
                <TextField type="label" size="md" as="span" className="text-[var(--ink-primary)]">
                  VM-BLR-01 · Slot Matrix
                </TextField>
              </div>
              <div className="flex items-center gap-2">
                <span className={tagVariants({ variant: isMaintenance ? 'default' : 'success' })}>
                  {isMaintenance ? 'Locked · Service' : 'Online · UPI QR Only'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {snap.slots.map(renderSlotCard)}
            </div>

            {/* Dispense Pickup Tray */}
            <div
              className={panelVariants({
                variant: snap.lastDispensed ? 'status-success' : 'inset',
                className: 'px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2',
              })}
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2
                  size={14}
                  className={
                    snap.lastDispensed ? 'text-[var(--brand-emerald)] shrink-0' : 'text-[var(--ink-subtle)] shrink-0'
                  }
                  aria-hidden="true"
                />
                {snap.lastDispensed ? (
                  <TextField type="small" tone="primary" as="span" className="truncate">
                    Pickup Tray: <strong>{snap.lastDispensed.items.map((i) => i.name).join(', ')}</strong> ({snap.lastDispensed.transactionId})
                  </TextField>
                ) : (
                  <TextField type="small" as="span">
                    Pickup Tray: Empty — complete a UPI QR payment to dispense
                  </TextField>
                )}
              </div>
              <TextField type="small" as="span">
                Max {MAX_ITEMS_PER_SESSION}/order
              </TextField>
            </div>
          </div>
        </div>

        {/* Right: Smart Display & UPI QR Terminal */}
        <div className="lg:col-span-5 space-y-3">
          <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2">
                {snap.state === 'PAYMENT' ? (
                  <QrCode size={15} className="text-[var(--accent)]" aria-hidden="true" />
                ) : isMaintenance ? (
                  <Wrench size={15} className="text-[var(--brand-rose)]" aria-hidden="true" />
                ) : (
                  <ShoppingCart size={15} className="text-[var(--ink-primary)]" aria-hidden="true" />
                )}
                <TextField type="label" size="md" as="span" className="text-[var(--ink-primary)]">
                  {snap.state === 'PAYMENT'
                    ? 'UPI QR Terminal'
                    : snap.state === 'DISPENSING'
                      ? 'Hardware Actuator'
                      : isMaintenance
                        ? 'Technician Console'
                        : 'Customer Screen'}
                </TextField>
              </div>
              {snap.session && (
                <span className={tagVariants({ variant: 'default' })}>
                  {snap.session.sessionId}
                </span>
              )}
            </div>

            {/* IDLE View */}
            {snap.state === 'IDLE' && (
              <div className="space-y-4">
                <div className={panelVariants({ variant: 'inset', className: 'p-4 space-y-2' })}>
                  <TextField type="subheading" size="sm" as="p" className="text-[var(--ink-primary)]">
                    Select an item to pay via UPI QR
                  </TextField>
                  <TextField type="body" size="sm" tone="muted" as="p">
                    Cashless vending flow: pick up to {MAX_ITEMS_PER_SESSION} stocked slots to generate a dynamic single-use UPI QR code.
                  </TextField>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => runAction(() => engine.enterMaintenance())}
                    className={buttonVariants({ variant: 'outline', size: 'sm', className: 'w-full' })}
                  >
                    <Wrench size={13} />
                    <span>Enter Maintenance Mode</span>
                  </button>
                </div>
              </div>
            )}

            {/* ITEM_SELECTED View */}
            {snap.state === 'ITEM_SELECTED' && snap.session && (
              <div className="space-y-4">
                <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)]">
                  {cartSummary.map((line) => (
                    <div
                      key={line.slotCode}
                      className="px-3 py-2 flex items-center justify-between gap-2 bg-[var(--bg-canvas)]"
                    >
                      <div className="min-w-0">
                        <div className="font-sans text-sm font-medium text-[var(--ink-primary)] truncate">
                          <span className="font-mono text-xs text-[var(--ink-muted)] mr-1.5">
                            {line.slotCode}
                          </span>
                          {line.name}
                        </div>
                        <TextField type="small" as="div">
                          ₹{line.price} × {line.count} = ₹{line.price * line.count}
                        </TextField>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => runAction(() => engine.removeSlotFromCart(line.slotCode))}
                          className={buttonVariants({ variant: 'outline', size: 'xs', className: 'px-1.5' })}
                          aria-label={`Remove one ${line.name}`}
                        >
                          <Minus size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => runAction(() => engine.selectSlot(line.slotCode))}
                          className={buttonVariants({ variant: 'outline', size: 'xs', className: 'px-1.5' })}
                          aria-label={`Add one more ${line.name}`}
                        >
                          <Plus size={11} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-baseline justify-between px-1">
                  <TextField type="label" size="sm" as="span">
                    Total Payable (INR)
                  </TextField>
                  <span className="font-mono text-lg font-bold text-[var(--ink-primary)] tabular-nums">
                    ₹{snap.session.totalAmount.toFixed(2)}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => runAction(() => engine.proceedToPay())}
                    className={buttonVariants({ variant: 'primary', size: 'sm', className: 'flex-1' })}
                  >
                    <QrCode size={13} />
                    <span>Generate UPI QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(() => engine.cancel())}
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* PAYMENT (UPI QR) View */}
            {snap.state === 'PAYMENT' && snap.payment && (
              <div className="space-y-4">
                {snap.lastFailureReason && (
                  <div
                    className={panelVariants({
                      variant: 'status-warning',
                      className: 'px-3 py-2 flex items-start gap-2',
                    })}
                  >
                    <AlertTriangle size={14} className="shrink-0 mt-0.5 text-[#8c6409] dark:text-[#e3b962]" />
                    <TextField type="small" tone="primary" as="p">
                      Last attempt failed: <strong>{snap.lastFailureReason}</strong>. State stayed in <code>PAYMENT</code> — retry or refresh QR without losing your cart.
                    </TextField>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
                  <UpiQrCode value={snap.payment.upiUri} />

                  <div className="w-full flex-1 space-y-2.5 min-w-0">
                    <div>
                      <TextField type="label" size="sm" as="div">
                        Amount Due
                      </TextField>
                      <div className="font-mono text-2xl font-bold text-[var(--ink-primary)] tabular-nums leading-tight">
                        ₹{snap.payment.amount.toFixed(2)}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <TextField type="small" as="div" className="truncate">
                        VPA: <strong className="text-[var(--ink-primary)]">{MERCHANT_UPI_ID}</strong>
                      </TextField>
                      <TextField type="small" as="div" className="truncate">
                        Ref: <strong className="text-[var(--ink-primary)]">{snap.payment.qrRef}</strong> (#{snap.payment.attempt})
                      </TextField>
                    </div>

                    <div className="space-y-1 pt-1">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
                          <Clock size={11} />
                          QR Expiry
                        </span>
                        <span className={`font-semibold tabular-nums ${remainingSec <= 15 ? 'text-[var(--brand-rose)]' : 'text-[var(--ink-primary)]'}`}>
                          {remainingSec}s
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] overflow-hidden">
                        <div
                          className={`h-full transition-all duration-200 ${remainingSec <= 15 ? 'bg-[var(--brand-rose)]' : 'bg-[var(--accent)]'}`}
                          style={{ width: `${remainingPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Simulated UPI App / Gateway Webhook Controls */}
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
                  <div className="flex items-center gap-1.5">
                    <Smartphone size={12} className="text-[var(--ink-muted)]" />
                    <TextField type="label" size="sm" as="span">
                      Simulate UPI Webhook Outcome
                    </TextField>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => runAction(() => engine.handlePaymentSuccess())}
                      className={buttonVariants({ variant: 'primary', size: 'xs' })}
                    >
                      <CheckCircle2 size={12} />
                      <span>Payment Success</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction(() => engine.handlePaymentFailure('UPI_TIMEOUT'))}
                      className={buttonVariants({ variant: 'outline', size: 'xs' })}
                    >
                      <XCircle size={12} />
                      <span>Fail / Timeout</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction(() => engine.regenerateQr())}
                      className={buttonVariants({ variant: 'secondary', size: 'xs' })}
                    >
                      <RefreshCw size={12} />
                      <span>Refresh QR</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction(() => engine.onTimeout())}
                      className={buttonVariants({ variant: 'outline', size: 'xs' })}
                    >
                      <Clock size={12} />
                      <span>Expire QR Now</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => runAction(() => engine.cancel())}
                    className={buttonVariants({ variant: 'ghost', size: 'xs', className: 'w-full border border-[var(--border-subtle)]' })}
                  >
                    Back to Cart (cancel)
                  </button>
                </div>
              </div>
            )}

            {/* DISPENSING View */}
            {snap.state === 'DISPENSING' && snap.session && (
              <div className="space-y-4">
                <div className={panelVariants({ variant: 'status-success', className: 'p-4 space-y-2' })}>
                  <TextField type="label" size="sm" tone="success" as="div">
                    UPI Payment Verified
                  </TextField>
                  <TextField type="subheading" size="sm" as="p" className="text-[var(--ink-primary)]">
                    Actuating slot{snap.session.slotCodes.length > 1 ? 's' : ''}{' '}
                    <span className="font-mono">{snap.session.slotCodes.join(', ')}</span>
                  </TextField>
                  <TextField type="small" as="p">
                    Txn ID: <strong className="text-[var(--ink-primary)]">{snap.activeTransactionId}</strong> · Amount: ₹{snap.session.totalAmount.toFixed(2)}
                  </TextField>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => runAction(() => engine.onDispenseSuccess())}
                    className={buttonVariants({ variant: 'primary', size: 'sm' })}
                  >
                    <CheckCircle2 size={13} />
                    <span>Dispense OK</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(() => engine.onDispenseFailed())}
                    className={buttonVariants({ variant: 'danger', size: 'sm' })}
                  >
                    <ShieldAlert size={13} />
                    <span>Simulate Jam</span>
                  </button>
                </div>
              </div>
            )}

            {/* MAINTENANCE View */}
            {isMaintenance && (
              <div className="space-y-4">
                <div className={panelVariants({ variant: 'status-error', className: 'p-4 space-y-1.5' })}>
                  <TextField type="label" size="sm" tone="danger" as="div">
                    Customer Traffic Locked
                  </TextField>
                  <TextField type="body" size="sm" tone="secondary" as="p">
                    Use the controls on each slot card to refill inventory or clear hardware jams, then bring the machine back online.
                  </TextField>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => runAction(() => engine.restockAll())}
                    className={buttonVariants({ variant: 'secondary', size: 'sm', className: 'flex-1' })}
                  >
                    Restock &amp; Unjam All
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(() => engine.exitMaintenance())}
                    className={buttonVariants({ variant: 'primary', size: 'sm', className: 'flex-1' })}
                  >
                    Exit Maintenance
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Late UPI Capture Edge-Case Simulator */}
          {snap.expiredQrs.some((q) => !q.lateCaptured) && (
            <div className={panelVariants({ variant: 'status-warning', className: 'p-3.5 space-y-2' })}>
              <TextField type="label" size="sm" tone="primary" as="div">
                Edge Case · Late UPI Capture
              </TextField>
              {snap.expiredQrs
                .filter((q) => !q.lateCaptured)
                .slice(0, 2)
                .map((q) => (
                  <div key={q.qrRef} className="flex flex-wrap items-center justify-between gap-2">
                    <TextField type="small" as="span">
                      Expired <strong>{q.qrRef}</strong> (₹{q.amount})
                    </TextField>
                    <button
                      type="button"
                      onClick={() => runAction(() => engine.simulateLateCapture(q.qrRef))}
                      className={buttonVariants({ variant: 'outline', size: 'xs' })}
                    >
                      Fire Late Webhook
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>

      {/* 3. TELEMETRY METRICS */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">
            Dispensed
          </TextField>
          <span className="font-mono text-lg font-semibold text-[var(--ink-primary)] tabular-nums">
            {snap.metrics.ordersDispensed}
          </span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">
            UPI Revenue
          </TextField>
          <span className="font-mono text-lg font-semibold text-[var(--brand-emerald)] tabular-nums">
            ₹{snap.metrics.totalRevenue}
          </span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">
            Failed Tries
          </TextField>
          <span className="font-mono text-lg font-semibold text-[var(--ink-primary)] tabular-nums">
            {snap.metrics.failedPayments}
          </span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm" as="span">
            DLQ Refunds
          </TextField>
          <span className={`font-mono text-lg font-semibold tabular-nums ${snap.metrics.dlqRefundCount > 0 ? 'text-[var(--brand-rose)]' : 'text-[var(--ink-primary)]'}`}>
            {snap.metrics.dlqRefundCount}
          </span>
        </div>
      </div>

      {/* 4. TRANSITION LOG & DLQ REFUNDS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] flex items-center justify-between">
            <TextField type="label" size="sm" as="span">
              State Transition Log
            </TextField>
            <TextField type="small" as="span">
              {snap.events.length} events
            </TextField>
          </div>
          <div className="max-h-44 overflow-y-auto divide-y divide-[var(--border-subtle)] font-mono text-[11px]">
            {snap.events.length === 0 ? (
              <div className="px-3.5 py-3 text-[var(--ink-subtle)]">
                No transitions yet — select a slot to start a vending session.
              </div>
            ) : (
              snap.events.slice(0, 12).map((ev) => (
                <div key={ev.id} className="px-3.5 py-2 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                  <span className="text-[var(--ink-subtle)] shrink-0">
                    {ev.from} → {ev.to}
                  </span>
                  <span className={`${EVENT_TONE_CLASS[ev.tone]} break-words`}>
                    {ev.detail}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] flex items-center justify-between">
            <TextField type="label" size="sm" as="span">
              DLQ Refund Queue
            </TextField>
            <TextField type="small" as="span">
              {snap.dlqRefunds.length} queued
            </TextField>
          </div>
          <div className="max-h-44 overflow-y-auto divide-y divide-[var(--border-subtle)] font-mono text-[11px]">
            {snap.dlqRefunds.length === 0 ? (
              <div className="px-3.5 py-3 text-[var(--ink-subtle)]">
                No refunds buffered. Trigger a dispense jam or late UPI capture to see DLQ recovery.
              </div>
            ) : (
              snap.dlqRefunds.map((r) => (
                <div key={r.refundId} className="px-3.5 py-2 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {r.refundId} · ₹{r.amount}
                    </span>
                    <span className={badgeVariants({ variant: r.reason === 'LATE_CAPTURE' ? 'warning' : 'destructive', size: 'xs' })}>
                      {r.reason}
                    </span>
                  </div>
                  <div className="text-[var(--ink-muted)] break-words">
                    {r.detail}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
