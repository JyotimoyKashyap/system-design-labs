export type VehicleSize = 'TWO_WHEELER' | 'COMPACT' | 'SEDAN' | 'SUV' | 'TRUCK';

export type SpotCategory =
  | 'TwoWheelerSpot'
  | 'StandardSpot'
  | 'LargeTruckSpot'
  | 'EvChargingSpot';

export interface Vehicle {
  licensePlate: string;
  size: VehicleSize;
  isElectric?: boolean;
}

export interface ParkingSpot {
  id: string;
  spotNumber: number;
  floorNumber: number;
  category: SpotCategory;
  supportedSize: VehicleSize;
  baseFee: number;
  additionalFee: number;
  isOccupied: boolean;
  vehicle: Vehicle | null;
}

export interface Fare {
  baseFare: number;
  additionalFare: number;
  serviceFee: number;
  totalFare: number;
}

export interface Ticket {
  id: string;
  vehicle: Vehicle;
  spotId: string;
  spotLabel: string;
  floorNumber: number;
  spotCategory: SpotCategory;
  baseFee: number;
  additionalFee: number;
  entryTimeMs: number;
  exitTimeMs: number | null;
  isPeakEntry: boolean;
  fare: Fare | null;
}

export interface ExitReceipt {
  ticket: Ticket;
  durationHours: number;
  fare: Fare;
}

export class DuplicateVehicleError extends Error {
  constructor(plate: string) {
    super(`Vehicle ${plate} is already parked inside the facility.`);
    this.name = 'DuplicateVehicleError';
  }
}

export class ParkingFullError extends Error {
  constructor(size: VehicleSize, isElectric = false) {
    super(
      isElectric
        ? `Parking Full: No EV charging bay available for ${size}.`
        : `Parking Full: No compatible spot available for ${size}.`,
    );
    this.name = 'ParkingFullError';
  }
}

export class TicketNotFoundError extends Error {
  constructor(ticketId: string) {
    super(`Active ticket ${ticketId} not found.`);
    this.name = 'TicketNotFoundError';
  }
}

export interface FareStrategy {
  calculateFare(
    ticket: Ticket,
    durationHours: number,
    fare: Fare,
  ): void;
}

export class BaseFareStrategy implements FareStrategy {
  calculateFare(ticket: Ticket, durationHours: number, fare: Fare): void {
    const billableHours = Math.max(1, durationHours);
    fare.baseFare = Math.round(billableHours * ticket.baseFee);
  }
}

export class PeakHoursStrategy implements FareStrategy {
  calculateFare(ticket: Ticket, _durationHours: number, fare: Fare): void {
    if (!ticket.isPeakEntry) return;
    fare.serviceFee += Math.round(fare.baseFare * 0.5);
  }
}

export class EvChargingStrategy implements FareStrategy {
  calculateFare(ticket: Ticket, _durationHours: number, fare: Fare): void {
    if (ticket.spotCategory !== 'EvChargingSpot') return;
    fare.additionalFare += ticket.additionalFee;
  }
}

export class HeavyVehicleStrategy implements FareStrategy {
  calculateFare(ticket: Ticket, _durationHours: number, fare: Fare): void {
    if (ticket.spotCategory !== 'LargeTruckSpot') return;
    fare.additionalFare += ticket.additionalFee;
  }
}

export class FareCalculator {
  private readonly strategies: FareStrategy[];

  constructor(strategies: FareStrategy[]) {
    this.strategies = [...strategies];
  }

  static defaultPipeline(): FareCalculator {
    return new FareCalculator([
      new BaseFareStrategy(),
      new PeakHoursStrategy(),
      new EvChargingStrategy(),
      new HeavyVehicleStrategy(),
    ]);
  }

  calculateFare(ticket: Ticket, durationHours: number): Fare {
    const fare: Fare = {
      baseFare: 0,
      additionalFare: 0,
      serviceFee: 0,
      totalFare: 0,
    };
    for (const strategy of this.strategies) {
      strategy.calculateFare(ticket, durationHours, fare);
    }
    fare.totalFare = fare.baseFare + fare.additionalFare + fare.serviceFee;
    return fare;
  }
}

export type GarageLayout = 'multi-floor' | 'single-floor';

export class ParkingLotEngine {
  private spots: ParkingSpot[] = [];
  private availablePoolByCategory: Record<SpotCategory, string[]> = {
    TwoWheelerSpot: [],
    StandardSpot: [],
    LargeTruckSpot: [],
    EvChargingSpot: [],
  };
  private activeTicketsByPlate = new Map<string, Ticket>();
  private activeTicketsById = new Map<string, Ticket>();
  private ticketSeq = 1;
  private readonly fareCalculator: FareCalculator;
  private readonly layout: GarageLayout;

  constructor(
    fareCalculator = FareCalculator.defaultPipeline(),
    layout: GarageLayout = 'multi-floor',
  ) {
    this.fareCalculator = fareCalculator;
    this.layout = layout;
    this.seedGarage();
  }

  static singleFloor(fareCalculator = FareCalculator.defaultPipeline()): ParkingLotEngine {
    return new ParkingLotEngine(fareCalculator, 'single-floor');
  }

  private seedGarage(): void {
    const multiFloorDefinitions: Array<Omit<ParkingSpot, 'isOccupied' | 'vehicle'>> = [
      // Floor 0 (Ground Level — Heavy Trucks, EV Fast Chargers, Ground Bikes & Priority Standard)
      { id: 'F0-B1', spotNumber: 1, floorNumber: 0, category: 'TwoWheelerSpot', supportedSize: 'TWO_WHEELER', baseFee: 20, additionalFee: 0 },
      { id: 'F0-B2', spotNumber: 2, floorNumber: 0, category: 'TwoWheelerSpot', supportedSize: 'TWO_WHEELER', baseFee: 20, additionalFee: 0 },
      { id: 'F0-S1', spotNumber: 3, floorNumber: 0, category: 'StandardSpot', supportedSize: 'COMPACT', baseFee: 60, additionalFee: 0 },
      { id: 'F0-E1', spotNumber: 4, floorNumber: 0, category: 'EvChargingSpot', supportedSize: 'SEDAN', baseFee: 60, additionalFee: 40 },
      { id: 'F0-E2', spotNumber: 5, floorNumber: 0, category: 'EvChargingSpot', supportedSize: 'SUV', baseFee: 60, additionalFee: 40 },
      { id: 'F0-T1', spotNumber: 6, floorNumber: 0, category: 'LargeTruckSpot', supportedSize: 'TRUCK', baseFee: 100, additionalFee: 30 },
      { id: 'F0-T2', spotNumber: 7, floorNumber: 0, category: 'LargeTruckSpot', supportedSize: 'TRUCK', baseFee: 100, additionalFee: 30 },

      // Floor 1 (Mezzanine — Bikes, Standard Sedans & Compacts, EV)
      { id: 'F1-B1', spotNumber: 101, floorNumber: 1, category: 'TwoWheelerSpot', supportedSize: 'TWO_WHEELER', baseFee: 15, additionalFee: 0 },
      { id: 'F1-S1', spotNumber: 102, floorNumber: 1, category: 'StandardSpot', supportedSize: 'COMPACT', baseFee: 50, additionalFee: 0 },
      { id: 'F1-S2', spotNumber: 103, floorNumber: 1, category: 'StandardSpot', supportedSize: 'SEDAN', baseFee: 50, additionalFee: 0 },
      { id: 'F1-S3', spotNumber: 104, floorNumber: 1, category: 'StandardSpot', supportedSize: 'SEDAN', baseFee: 50, additionalFee: 0 },
      { id: 'F1-E1', spotNumber: 105, floorNumber: 1, category: 'EvChargingSpot', supportedSize: 'SEDAN', baseFee: 55, additionalFee: 40 },

      // Floor 2 (Upper Deck — Economy Standard & SUV Overflow)
      { id: 'F2-S1', spotNumber: 201, floorNumber: 2, category: 'StandardSpot', supportedSize: 'COMPACT', baseFee: 40, additionalFee: 0 },
      { id: 'F2-S2', spotNumber: 202, floorNumber: 2, category: 'StandardSpot', supportedSize: 'SEDAN', baseFee: 40, additionalFee: 0 },
      { id: 'F2-S3', spotNumber: 203, floorNumber: 2, category: 'StandardSpot', supportedSize: 'SEDAN', baseFee: 40, additionalFee: 0 },
      { id: 'F2-S4', spotNumber: 204, floorNumber: 2, category: 'StandardSpot', supportedSize: 'SUV', baseFee: 45, additionalFee: 0 },
    ];

    const singleFloorDefinitions: Array<Omit<ParkingSpot, 'isOccupied' | 'vehicle'>> = [
      // North Row: Bike Zone (B1-B2), Standard Zone (S1-S2), EV Zone (E1)
      { id: 'F0-B1', spotNumber: 1, floorNumber: 0, category: 'TwoWheelerSpot', supportedSize: 'TWO_WHEELER', baseFee: 20, additionalFee: 0 },
      { id: 'F0-B2', spotNumber: 2, floorNumber: 0, category: 'TwoWheelerSpot', supportedSize: 'TWO_WHEELER', baseFee: 20, additionalFee: 0 },
      { id: 'F0-S1', spotNumber: 3, floorNumber: 0, category: 'StandardSpot', supportedSize: 'COMPACT', baseFee: 60, additionalFee: 0 },
      { id: 'F0-S2', spotNumber: 4, floorNumber: 0, category: 'StandardSpot', supportedSize: 'SEDAN', baseFee: 60, additionalFee: 0 },
      { id: 'F0-E1', spotNumber: 7, floorNumber: 0, category: 'EvChargingSpot', supportedSize: 'SEDAN', baseFee: 60, additionalFee: 40 },

      // South Row: Standard Zone (S3-S4), Heavy Truck Zone (T1-T2), EV Zone (E2)
      { id: 'F0-S3', spotNumber: 5, floorNumber: 0, category: 'StandardSpot', supportedSize: 'SEDAN', baseFee: 60, additionalFee: 0 },
      { id: 'F0-S4', spotNumber: 6, floorNumber: 0, category: 'StandardSpot', supportedSize: 'SUV', baseFee: 60, additionalFee: 0 },
      { id: 'F0-T1', spotNumber: 9, floorNumber: 0, category: 'LargeTruckSpot', supportedSize: 'TRUCK', baseFee: 100, additionalFee: 30 },
      { id: 'F0-T2', spotNumber: 10, floorNumber: 0, category: 'LargeTruckSpot', supportedSize: 'TRUCK', baseFee: 100, additionalFee: 30 },
      { id: 'F0-E2', spotNumber: 8, floorNumber: 0, category: 'EvChargingSpot', supportedSize: 'SUV', baseFee: 60, additionalFee: 40 },
    ];

    const definitions =
      this.layout === 'single-floor' ? singleFloorDefinitions : multiFloorDefinitions;

    this.spots = definitions.map((d) => ({
      ...d,
      isOccupied: false,
      vehicle: null,
    }));

    // Order queues by floor ascending so FIFO claim always picks the nearest/lowest-floor spot first
    const ordered = [...this.spots].sort(
      (a, b) => a.floorNumber - b.floorNumber || a.spotNumber - b.spotNumber,
    );
    for (const spot of ordered) {
      this.availablePoolByCategory[spot.category].push(spot.id);
    }
  }

  private resolveCandidateCategories(vehicle: Vehicle): SpotCategory[] {
    if (vehicle.isElectric && vehicle.size !== 'TRUCK') {
      return ['EvChargingSpot'];
    }
    switch (vehicle.size) {
      case 'TWO_WHEELER':
        return ['TwoWheelerSpot'];
      case 'COMPACT':
      case 'SEDAN':
        return ['StandardSpot'];
      case 'SUV':
        // Best-fit: Standard bays when configured or LargeTruckSpot fallback
        return ['StandardSpot', 'LargeTruckSpot'];
      case 'TRUCK':
        return ['LargeTruckSpot'];
    }
  }

  assignVehicle(
    rawVehicle: Vehicle,
    options: { nowMs?: number; isPeak?: boolean } = {},
  ): Ticket {
    const plate = rawVehicle.licensePlate.trim().toUpperCase();
    if (!plate) {
      throw new Error('License plate is required.');
    }
    if (this.activeTicketsByPlate.has(plate)) {
      throw new DuplicateVehicleError(plate);
    }

    const vehicle: Vehicle = {
      licensePlate: plate,
      size: rawVehicle.size,
      isElectric: Boolean(rawVehicle.isElectric),
    };

    const candidates = this.resolveCandidateCategories(vehicle);
    let claimedSpot: ParkingSpot | undefined;

    for (const category of candidates) {
      const pool = this.availablePoolByCategory[category];
      if (pool.length > 0) {
        const spotId = pool.shift()!;
        claimedSpot = this.spots.find((s) => s.id === spotId);
        if (claimedSpot) break;
      }
    }

    if (!claimedSpot) {
      throw new ParkingFullError(vehicle.size, vehicle.isElectric);
    }

    claimedSpot.isOccupied = true;
    claimedSpot.vehicle = vehicle;

    const ticket: Ticket = {
      id: `TKT-${String(this.ticketSeq++).padStart(4, '0')}`,
      vehicle,
      spotId: claimedSpot.id,
      spotLabel: claimedSpot.id,
      floorNumber: claimedSpot.floorNumber,
      spotCategory: claimedSpot.category,
      baseFee: claimedSpot.baseFee,
      additionalFee: claimedSpot.additionalFee,
      entryTimeMs: options.nowMs ?? Date.now(),
      exitTimeMs: null,
      isPeakEntry: Boolean(options.isPeak),
      fare: null,
    };

    this.activeTicketsByPlate.set(plate, ticket);
    this.activeTicketsById.set(ticket.id, ticket);

    return { ...ticket, vehicle: { ...ticket.vehicle } };
  }

  previewFare(ticketId: string, nowMs = Date.now()): ExitReceipt {
    const ticket = this.activeTicketsById.get(ticketId);
    if (!ticket) {
      throw new TicketNotFoundError(ticketId);
    }

    const elapsedMs = Math.max(0, nowMs - ticket.entryTimeMs);
    const rawHours = elapsedMs / (60 * 60 * 1000);
    const durationHours = Math.max(1, Math.ceil(rawHours * 2) / 2);
    const fare = this.fareCalculator.calculateFare(ticket, durationHours);

    return {
      ticket: { ...ticket, vehicle: { ...ticket.vehicle } },
      durationHours,
      fare,
    };
  }

  releaseVehicle(ticketId: string, nowMs = Date.now()): ExitReceipt {
    const ticket = this.activeTicketsById.get(ticketId);
    if (!ticket) {
      throw new TicketNotFoundError(ticketId);
    }

    const preview = this.previewFare(ticketId, nowMs);
    const spot = this.spots.find((s) => s.id === ticket.spotId);
    if (spot) {
      spot.isOccupied = false;
      spot.vehicle = null;
      // Return freed spot to the front of its category pool while maintaining floor proximity order
      const pool = this.availablePoolByCategory[spot.category];
      pool.unshift(spot.id);
      pool.sort((idA, idB) => {
        const a = this.spots.find((s) => s.id === idA)!;
        const b = this.spots.find((s) => s.id === idB)!;
        return a.floorNumber - b.floorNumber || a.spotNumber - b.spotNumber;
      });
    }

    ticket.exitTimeMs = nowMs;
    ticket.fare = preview.fare;

    this.activeTicketsByPlate.delete(ticket.vehicle.licensePlate);
    this.activeTicketsById.delete(ticket.id);

    return {
      ticket: { ...ticket, vehicle: { ...ticket.vehicle }, fare: { ...preview.fare } },
      durationHours: preview.durationHours,
      fare: preview.fare,
    };
  }

  getSpots(): ParkingSpot[] {
    return this.spots.map((s) => ({
      ...s,
      vehicle: s.vehicle ? { ...s.vehicle } : null,
    }));
  }

  getActiveTickets(): Ticket[] {
    return Array.from(this.activeTicketsById.values()).map((t) => ({
      ...t,
      vehicle: { ...t.vehicle },
    }));
  }

  getPoolAvailability(): Record<SpotCategory, { available: number; total: number }> {
    const counts: Record<SpotCategory, { available: number; total: number }> = {
      TwoWheelerSpot: { available: 0, total: 0 },
      StandardSpot: { available: 0, total: 0 },
      LargeTruckSpot: { available: 0, total: 0 },
      EvChargingSpot: { available: 0, total: 0 },
    };

    for (const spot of this.spots) {
      counts[spot.category].total += 1;
      if (!spot.isOccupied) {
        counts[spot.category].available += 1;
      }
    }
    return counts;
  }

  reset(): void {
    this.activeTicketsByPlate.clear();
    this.activeTicketsById.clear();
    this.availablePoolByCategory = {
      TwoWheelerSpot: [],
      StandardSpot: [],
      LargeTruckSpot: [],
      EvChargingSpot: [],
    };
    this.ticketSeq = 1;
    this.seedGarage();
  }
}
