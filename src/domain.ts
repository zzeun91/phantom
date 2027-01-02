export const MANAGEMENT_PERIODS = [
  { value: "fourWeeks", label: "4주 단위", description: "28일 기준" },
  { value: "monthly", label: "월 단위", description: "달력 기준" },
  { value: "eightWeeks", label: "8주 단위", description: "56일 기준" },
  { value: "twoMonths", label: "2개월 단위", description: "달력 기준" },
] as const;

export const WASH_FREQUENCIES = [
  { value: "weekly", label: "매주", description: "주 1회" },
  { value: "biweekly", label: "격주", description: "2주 1회" },
  { value: "monthly", label: "1회", description: "매월 1회" },
] as const;

export const PAYMENT_METHODS = [
  { value: "transfer", label: "송금" },
  { value: "card", label: "카드" },
  { value: "cash", label: "현금" },
] as const;

export const BILLING_TIMINGS = [
  { value: "prepaid", label: "선불" },
  { value: "postpaid", label: "후불" },
  { value: "automatic_debit", label: "자동이체" },
] as const;

export const VEHICLE_SIZES = [
  { value: "regular", label: "일반" },
  { value: "mid_large", label: "중대형" },
  { value: "extra_large", label: "초대형" },
  { value: "extra_extra_large", label: "초초대형" },
] as const;

export const APARTMENTS = [
  { value: "구월동 롯데", firstBuilding: 2103, lastBuilding: 2411 },
  { value: "구월동 힐스테이트", firstBuilding: 1101, lastBuilding: 1511 },
  { value: "송도 그린워크 1차", firstBuilding: 1601, lastBuilding: 1606 },
  { value: "송도 그린워크 2차", firstBuilding: 1101, lastBuilding: 1106 },
  { value: "송도 그린워크 3차", firstBuilding: 1801, lastBuilding: 1806 },
] as const;

export type ManagementPeriod = (typeof MANAGEMENT_PERIODS)[number]["value"];
export type WashFrequency = (typeof WASH_FREQUENCIES)[number]["value"];
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]["value"];
export type BillingTiming = (typeof BILLING_TIMINGS)[number]["value"];
export type VehicleSize = (typeof VEHICLE_SIZES)[number]["value"];
export type InteriorWashesPerPeriod = 1 | 2;
export type Service = "standard" | "interior" | "inside-out" | "premium";

export function isVehicleSize(value: unknown): value is VehicleSize {
  return VEHICLE_SIZES.some((size) => size.value === value);
}

export function isInteriorWashesPerPeriod(
  value: unknown,
): value is InteriorWashesPerPeriod {
  return value === 1 || value === 2;
}

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return PAYMENT_METHODS.some((method) => method.value === value);
}

export function isBillingTiming(value: unknown): value is BillingTiming {
  return BILLING_TIMINGS.some((timing) => timing.value === value);
}

export function normalizePhoneNumber(value: string): string {
  return value.replace(/\D/g, "");
}

export function formatPhoneNumber(value: string): string {
  const digits = normalizePhoneNumber(value).slice(0, 11);
  if (digits === "010") return "010-";
  if (digits.length <= 3) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
}

export function formatBusinessRegistrationNumber(value: string): string {
  const digits = normalizePhoneNumber(value).slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
}

export function isMobilePhoneNumber(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (/^010\d{8}$/.test(value) || /^010-\d{4}-\d{4}$/.test(value))
  );
}

export function isService(value: unknown): value is Service {
  return (
    value === "standard" ||
    value === "interior" ||
    value === "inside-out" ||
    value === "premium"
  );
}

export type Vehicle = {
  id: string;
  isActive: boolean;
  billingGroupId: string | null;
  payerVehicleId: string | null;
  apartmentName: string;
  ownerPhone: string;
  payerPhone: string;
  payerNames: string[];
  apartmentBuilding: string;
  parkingFloor: string;
  plate: string;
  model: string;
  vehicleSize: VehicleSize | null;
  color: string;
  externalCost: number;
  interiorCost: number;
  discountCost: number;
  vatApplicable: boolean;
  paymentMethod: PaymentMethod | null;
  billingTiming: BillingTiming | null;
  taxInvoiceRequired: boolean;
  businessRegistrationNumber: string;
  taxInvoiceEmail: string;
  managementPeriod: ManagementPeriod;
  washFrequency: WashFrequency;
  isRandomSchedule?: boolean;
  weekdays: string[];
  monthlyDay?: number | null;
  startDate: string;
  service: Service;
  interiorWashesPerPeriod: InteriorWashesPerPeriod | null;
  note: string;
  createdAt: string;
};

export type Employee = {
  id: string;
  name: string;
  assignedApartments: string[];
  payPerVehicle: number | null;
  createdAt: string;
};

export type WashLog = {
  id: string;
  employeeId: string;
  apartmentName: string;
  date: string;
  count: number;
};

export type VehicleWashRecord = {
  vehicleId: string;
  date: string;
  completedAt: string;
};

export type VehicleWashReschedule = {
  vehicleId: string;
  scheduledDate: string;
  rescheduledDate: string;
  updatedAt: string;
};

export type VehicleWashCancellation = {
  vehicleId: string;
  scheduledDate: string;
  canceledAt: string;
};

export type VehicleWashAddition = {
  vehicleId: string;
  date: string;
  createdAt: string;
};

export type VehicleScheduleHorizon = {
  vehicleId: string;
  throughDate: string;
  updatedAt: string;
};

export type VehiclePostponementStatus = "postponed" | "postponed_completed";

export type VehicleWashStatus =
  | "scheduled"
  | "completed"
  | VehiclePostponementStatus;

export function isVehicleWashStatus(
  value: unknown,
): value is VehicleWashStatus {
  return (
    value === "scheduled" ||
    value === "completed" ||
    value === "postponed" ||
    value === "postponed_completed"
  );
}

export type VehiclePostponementRecord = {
  vehicleId: string;
  date: string;
  status: VehiclePostponementStatus;
  updatedAt: string;
};

export type VehicleWashMemo = {
  vehicleId: string;
  date: string;
  memo: string;
  specialNote: string;
  updatedAt: string;
};

export type VehicleWashServiceOverride = {
  vehicleId: string;
  date: string;
  service: "standard" | "interior" | "inside-out" | "simple";
  updatedAt: string;
};

export type VehicleWashStatusResult = {
  vehicleId: string;
  date: string;
  status: VehicleWashStatus;
  updatedAt: string;
};

export type VehicleWashPostponementResult = {
  vehicleWashRecords: VehicleWashRecord[];
  vehiclePostponements: VehiclePostponementRecord[];
  vehicleWashMemos: VehicleWashMemo[];
  vehicleWashReschedules: VehicleWashReschedule[];
  vehicleWashCancellations: VehicleWashCancellation[];
  vehicleWashServiceOverrides: VehicleWashServiceOverride[];
};

export type VehicleWashRescheduleResult = VehicleWashPostponementResult & {
  reschedule: VehicleWashReschedule;
  vehicleStartDate: string;
};

export type PayrollPayment = {
  employeeId: string;
  month: string;
  paidAt: string;
};

const WEEKDAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;

export function adjustMonthlyWashDate(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey;
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== dateKey
  ) {
    return dateKey;
  }
  const weekday = date.getUTCDay();
  if (weekday !== 5 && weekday !== 6) return dateKey;

  const offsets = weekday === 5 ? [-1, 2] : [-2, 1];
  const month = dateKey.slice(0, 7);
  const candidates = offsets
    .map((offset) => {
      const candidate = new Date(date);
      candidate.setUTCDate(candidate.getUTCDate() + offset);
      return {
        date: candidate.toISOString().slice(0, 10),
        distance: Math.abs(offset),
      };
    })
    .filter((candidate) => candidate.date.startsWith(month))
    .sort((a, b) => a.distance - b.distance);
  return candidates[0]?.date ?? dateKey;
}

function monthlyNominalDate(year: number, month: number, day: number) {
  const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, lastDayOfMonth)))
    .toISOString()
    .slice(0, 10);
}

export function isVehicleScheduledOnDate(
  vehicle: Pick<
    Vehicle,
    | "id"
    | "isActive"
    | "startDate"
    | "washFrequency"
    | "isRandomSchedule"
    | "weekdays"
    | "monthlyDay"
  >,
  dateKey: string,
  reschedules: VehicleWashReschedule[] = [],
  scheduleThroughDate?: string,
  cancellations: VehicleWashCancellation[] = [],
  additions: VehicleWashAddition[] = [],
): boolean {
  if (!vehicle.isActive) return false;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return false;
  }

  const date = new Date(`${dateKey}T00:00:00.000Z`);
  const startDate = new Date(`${vehicle.startDate}T00:00:00.000Z`);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== dateKey
  ) {
    return false;
  }
  const vehicleReschedules = reschedules.filter(
    (reschedule) => reschedule.vehicleId === vehicle.id,
  );
  const canceledScheduleDates = new Set(
    cancellations
      .filter((cancellation) => cancellation.vehicleId === vehicle.id)
      .map((cancellation) => cancellation.scheduledDate),
  );
  const rescheduledOccurrence = vehicleReschedules.find(
    (reschedule) => reschedule.rescheduledDate === dateKey,
  );
  const additionDates = new Set(
    additions
      .filter((addition) => addition.vehicleId === vehicle.id)
      .map((addition) => addition.date),
  );
  const isAddition =
    additionDates.has(dateKey) ||
    (rescheduledOccurrence !== undefined &&
      additionDates.has(rescheduledOccurrence.scheduledDate));
  if (
    scheduleThroughDate &&
    dateKey > scheduleThroughDate &&
    !isAddition &&
    !rescheduledOccurrence
  ) {
    return false;
  }
  if (
    rescheduledOccurrence &&
    !canceledScheduleDates.has(rescheduledOccurrence.scheduledDate)
  ) {
    return true;
  }
  if (canceledScheduleDates.has(dateKey)) return false;
  if (
    vehicleReschedules.some(
      (reschedule) => reschedule.scheduledDate === dateKey,
    )
  ) {
    return false;
  }
  if (additionDates.has(dateKey)) return true;
  if (vehicle.isRandomSchedule === true) return false;

  if (
    !Number.isFinite(startDate.getTime()) ||
    startDate.toISOString().slice(0, 10) !== vehicle.startDate
  ) {
    return false;
  }

  if (vehicle.washFrequency === "monthly") {
    const monthlyDay = vehicle.monthlyDay ?? startDate.getUTCDate();
    if (!Number.isInteger(monthlyDay) || monthlyDay < 1 || monthlyDay > 31) {
      return false;
    }
    const firstOccurrence = adjustMonthlyWashDate(
      monthlyNominalDate(
        startDate.getUTCFullYear(),
        startDate.getUTCMonth(),
        monthlyDay,
      ),
    );
    if (dateKey < firstOccurrence) return false;
    if (dateKey === firstOccurrence) return true;

    const nominalDate = monthlyNominalDate(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      monthlyDay,
    );
    return adjustMonthlyWashDate(nominalDate) === dateKey;
  }

  if (dateKey < vehicle.startDate) return false;

  if (!vehicle.weekdays.includes(WEEKDAY_NAMES[date.getUTCDay()])) {
    return false;
  }
  if (vehicle.washFrequency === "weekly") return true;

  const startWeek = Math.floor(
    (startDate.getTime() - ((startDate.getUTCDay() + 6) % 7) * DAY_MILLISECONDS) /
      (7 * DAY_MILLISECONDS),
  );
  const targetWeek = Math.floor(
    (date.getTime() - ((date.getUTCDay() + 6) % 7) * DAY_MILLISECONDS) /
      (7 * DAY_MILLISECONDS),
  );
  return (targetWeek - startWeek) % 2 === 0;
}

export function getFollowingVehicleWashScheduleDates(
  vehicle: Pick<
    Vehicle,
    | "id"
    | "isActive"
    | "startDate"
    | "washFrequency"
    | "isRandomSchedule"
    | "weekdays"
    | "monthlyDay"
  >,
  afterDate: string,
  count: number,
  excludedDates: ReadonlySet<string> = new Set(),
): string[] {
  if (
    vehicle.isRandomSchedule === true ||
    !/^\d{4}-\d{2}-\d{2}$/.test(afterDate) ||
    !Number.isSafeInteger(count) ||
    count <= 0
  ) {
    return [];
  }

  const firstCandidate = new Date(`${afterDate}T00:00:00.000Z`);
  if (
    !Number.isFinite(firstCandidate.getTime()) ||
    firstCandidate.toISOString().slice(0, 10) !== afterDate
  ) {
    return [];
  }
  const minimumDaysAfter = vehicle.washFrequency === "biweekly" ? 14 : 2;
  firstCandidate.setUTCDate(firstCandidate.getUTCDate() + minimumDaysAfter);
  const cadenceVehicle =
    vehicle.washFrequency === "biweekly"
      ? { ...vehicle, startDate: afterDate }
      : vehicle;

  const daysPerOccurrence =
    vehicle.washFrequency === "monthly"
      ? 32
      : vehicle.washFrequency === "biweekly"
        ? 14
        : 7;
  const maxDaysToSearch = count * daysPerOccurrence + 366;
  const dates: string[] = [];
  for (let offset = 0; offset <= maxDaysToSearch && dates.length < count; offset += 1) {
    const candidate = new Date(firstCandidate);
    candidate.setUTCDate(candidate.getUTCDate() + offset);
    const dateKey = candidate.toISOString().slice(0, 10);
    if (
      !excludedDates.has(dateKey) &&
      isVehicleScheduledOnDate(cadenceVehicle, dateKey)
    ) {
      dates.push(dateKey);
    }
  }
  return dates;
}

function getManagementPeriodBounds(
  vehicle: Pick<Vehicle, "managementPeriod" | "washFrequency" | "startDate">,
  dateKey: string,
): { start: number; end: number } | null {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== dateKey
  ) {
    return null;
  }
  if (
    vehicle.managementPeriod === "monthly" ||
    vehicle.managementPeriod === "twoMonths"
  ) {
    const monthCount = vehicle.managementPeriod === "twoMonths" ? 2 : 1;
    const month =
      vehicle.managementPeriod === "twoMonths"
        ? Math.floor(date.getUTCMonth() / 2) * 2
        : date.getUTCMonth();
    const start = Date.UTC(date.getUTCFullYear(), month, 1);
    return {
      start,
      end: Date.UTC(date.getUTCFullYear(), month + monthCount, 1),
    };
  }

  const firstWashDate =
    vehicle.washFrequency === "monthly"
      ? adjustMonthlyWashDate(vehicle.startDate)
      : vehicle.startDate;
  const startDate = new Date(`${firstWashDate}T00:00:00.000Z`);
  const elapsedDays = Math.floor(
    (date.getTime() - startDate.getTime()) / DAY_MILLISECONDS,
  );
  if (elapsedDays < 0) return null;

  const periodDays = vehicle.managementPeriod === "fourWeeks" ? 28 : 56;
  const periodIndex = Math.floor(elapsedDays / periodDays);
  const start = startDate.getTime() + periodIndex * periodDays * DAY_MILLISECONDS;
  return { start, end: start + periodDays * DAY_MILLISECONDS };
}

export function getManagementPeriodRange(
  vehicle: Pick<Vehicle, "managementPeriod" | "washFrequency" | "startDate">,
  dateKey: string,
): { startDate: string; endDate: string } | null {
  const bounds = getManagementPeriodBounds(vehicle, dateKey);
  if (!bounds) return null;
  return {
    startDate: new Date(bounds.start).toISOString().slice(0, 10),
    endDate: new Date(bounds.end - DAY_MILLISECONDS)
      .toISOString()
      .slice(0, 10),
  };
}

export function getManagementPeriodEndDate(
  vehicle: Pick<Vehicle, "managementPeriod" | "washFrequency" | "startDate">,
  dateKey: string,
): string | null {
  const period = getManagementPeriodBounds(vehicle, dateKey);
  return period
    ? new Date(period.end - DAY_MILLISECONDS).toISOString().slice(0, 10)
    : null;
}

export function getNextManagementPeriodEndDate(
  vehicle: Pick<Vehicle, "managementPeriod" | "washFrequency" | "startDate">,
  throughDate: string,
): string | null {
  const currentEnd = new Date(`${throughDate}T00:00:00.000Z`);
  if (
    !Number.isFinite(currentEnd.getTime()) ||
    currentEnd.toISOString().slice(0, 10) !== throughDate
  ) {
    return null;
  }
  if (
    vehicle.managementPeriod === "fourWeeks" ||
    vehicle.managementPeriod === "eightWeeks"
  ) {
    currentEnd.setUTCDate(
      currentEnd.getUTCDate() +
        (vehicle.managementPeriod === "fourWeeks" ? 28 : 56),
    );
    return currentEnd.toISOString().slice(0, 10);
  }
  currentEnd.setUTCDate(currentEnd.getUTCDate() + 1);
  return getManagementPeriodEndDate(
    vehicle,
    currentEnd.toISOString().slice(0, 10),
  );
}

export function getVehicleWashServiceOnDate(
  vehicle: Vehicle,
  dateKey: string,
  reschedules: VehicleWashReschedule[] = [],
  scheduleThroughDate?: string,
  cancellations: VehicleWashCancellation[] = [],
  additions: VehicleWashAddition[] = [],
  serviceOverrides: VehicleWashServiceOverride[] = [],
): Service | "simple" {
  if (
    !isVehicleScheduledOnDate(
      vehicle,
      dateKey,
      reschedules,
      scheduleThroughDate,
      cancellations,
      additions,
    )
  ) {
    return vehicle.service;
  }

  const serviceOverride = serviceOverrides.find(
    (override) =>
      override.vehicleId === vehicle.id && override.date === dateKey,
  );
  if (serviceOverride) return serviceOverride.service;
  if (vehicle.isRandomSchedule === true) return vehicle.service;
  if (
    vehicle.service !== "inside-out" ||
    !isInteriorWashesPerPeriod(vehicle.interiorWashesPerPeriod)
  ) {
    return vehicle.service;
  }

  const period = getManagementPeriodBounds(vehicle, dateKey);
  if (!period) return "standard";

  const getScheduledDates = (bounds: { start: number; end: number }) => {
    const dates: string[] = [];
    for (
      let timestamp = bounds.start;
      timestamp < bounds.end;
      timestamp += DAY_MILLISECONDS
    ) {
      const scheduledDate = new Date(timestamp).toISOString().slice(0, 10);
      if (
        isVehicleScheduledOnDate(
          vehicle,
          scheduledDate,
          reschedules,
          scheduleThroughDate,
          cancellations,
          additions,
        )
      ) {
        dates.push(scheduledDate);
      }
    }
    return dates;
  };
  const scheduledDates = getScheduledDates(period);

  const visitIndex = scheduledDates.indexOf(dateKey);
  if (visitIndex < 0) return "standard";
  const defaultInteriorVisitIndexes = (visitCount: number) => {
    if (visitCount === 0) return [];
    if (vehicle.interiorWashesPerPeriod === 1 || visitCount === 1) {
      return [0];
    }
    return [0, Math.floor(visitCount / 2)];
  };

  const previousPeriodDate = new Date(
    period.start - DAY_MILLISECONDS,
  )
    .toISOString()
    .slice(0, 10);
  const previousPeriod = getManagementPeriodBounds(vehicle, previousPeriodDate);
  const previousScheduledDates = previousPeriod
    ? getScheduledDates(previousPeriod)
    : [];
  const previousInteriorVisitIndexes = new Set(
    defaultInteriorVisitIndexes(previousScheduledDates.length),
  );
  previousScheduledDates.forEach((date, index) => {
    const override = serviceOverrides.find(
      (item) => item.vehicleId === vehicle.id && item.date === date,
    );
    if (!override) return;
    previousInteriorVisitIndexes.delete(index);
    if (override.service === "inside-out" || override.service === "interior") {
      previousInteriorVisitIndexes.add(index);
    }
  });

  const interiorVisitIndexes = [...previousInteriorVisitIndexes]
    .sort((left, right) => left - right)
    .slice(0, vehicle.interiorWashesPerPeriod);
  for (const index of defaultInteriorVisitIndexes(scheduledDates.length)) {
    if (interiorVisitIndexes.length >= vehicle.interiorWashesPerPeriod) break;
    if (!interiorVisitIndexes.includes(index)) interiorVisitIndexes.push(index);
  }
  const matchedVisitIndexes = new Set(
    interiorVisitIndexes.map((index) =>
      Math.min(index, scheduledDates.length - 1),
    ),
  );
  return matchedVisitIndexes.has(visitIndex) ? "inside-out" : "standard";
}

export function isInteriorWashScheduledOnDate(
  vehicle: Vehicle,
  dateKey: string,
  reschedules: VehicleWashReschedule[] = [],
  scheduleThroughDate?: string,
  cancellations: VehicleWashCancellation[] = [],
  additions: VehicleWashAddition[] = [],
  serviceOverrides: VehicleWashServiceOverride[] = [],
): boolean {
  const service = getVehicleWashServiceOnDate(
    vehicle,
    dateKey,
    reschedules,
    scheduleThroughDate,
    cancellations,
    additions,
    serviceOverrides,
  );
  return service === "inside-out" || service === "interior";
}

export type AppState = {
  vehicles: Vehicle[];
  employees: Employee[];
  logs: WashLog[];
  vehicleWashRecords: VehicleWashRecord[];
  vehiclePostponements: VehiclePostponementRecord[];
  vehicleWashMemos: VehicleWashMemo[];
  vehicleWashServiceOverrides: VehicleWashServiceOverride[];
  vehicleWashReschedules: VehicleWashReschedule[];
  vehicleWashCancellations: VehicleWashCancellation[];
  vehicleWashAdditions: VehicleWashAddition[];
  vehicleScheduleHorizons: VehicleScheduleHorizon[];
  payments: PayrollPayment[];
};

export type VehicleScheduleBackupOverwrite = {
  vehicle: Vehicle;
  scheduleHorizon: VehicleScheduleHorizon;
  vehicleWashRecords: VehicleWashRecord[];
  vehiclePostponements: VehiclePostponementRecord[];
  vehicleWashMemos: VehicleWashMemo[];
  vehicleWashReschedules: VehicleWashReschedule[];
  vehicleWashCancellations: VehicleWashCancellation[];
  vehicleWashAdditions: VehicleWashAddition[];
  vehicleWashServiceOverrides: VehicleWashServiceOverride[];
};
