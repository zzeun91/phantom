import {
  APARTMENTS,
  getManagementPeriodEndDate,
  getNextManagementPeriodEndDate,
  getFollowingVehicleWashScheduleDates,
  isBillingTiming,
  isInteriorWashesPerPeriod,
  isMobilePhoneNumber,
  isPaymentMethod,
  isVehicleScheduledOnDate,
  isVehicleWashStatus,
  isVehicleSize,
  normalizePhoneNumber,
} from "../src/domain";
import type {
  AppState,
  BillingTiming,
  Employee,
  InteriorWashesPerPeriod,
  ManagementPeriod,
  PaymentMethod,
  PayrollPayment,
  Service,
  Vehicle,
  VehicleSize,
  VehiclePostponementRecord,
  VehiclePostponementStatus,
  VehicleScheduleHorizon,
  VehicleWashMemo,
  VehicleWashServiceOverride,
  VehicleWashAddition,
  VehicleWashCancellation,
  VehicleWashReschedule,
  VehicleWashRescheduleResult,
  VehicleWashPostponementResult,
  VehicleWashStatusResult,
  VehicleWashRecord,
  VehicleScheduleBackupOverwrite,
  WashFrequency,
  WashLog,
} from "../src/domain";

const WEEKDAY_NAMES = ["월", "화", "수", "목", "금", "토", "일"];

class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type VehicleRow = {
  id: string;
  is_active: number;
  billing_group_id: string | null;
  payer_vehicle_id: string | null;
  apartment_name: string;
  owner_phone: string;
  payer_phone: string;
  payer_names_json: string;
  apartment_building: string;
  parking_floor: string;
  plate: string;
  model: string;
  vehicle_size: VehicleSize | null;
  color: string;
  external_cost: number;
  interior_cost: number;
  discount_cost: number;
  vat_applicable: number;
  payment_method: PaymentMethod | null;
  billing_timing: BillingTiming | null;
  tax_invoice_required: number;
  business_registration_number: string;
  tax_invoice_email: string;
  management_period: ManagementPeriod;
  wash_frequency: WashFrequency;
  is_random_schedule: number;
  weekdays_json: string;
  monthly_day: number | null;
  start_date: string;
  service: Service;
  interior_washes_per_period: InteriorWashesPerPeriod | null;
  note: string;
  created_at: string;
};
type EmployeeRow = {
  id: string;
  name: string;
  assigned_apartments_json: string;
  pay_per_vehicle: number | null;
  created_at: string;
};
type WashLogRow = {
  id: string;
  employee_id: string;
  apartment_name: string;
  date: string;
  count: number;
};
type PaymentRow = {
  employee_id: string;
  month: string;
  paid_at: string;
};
type VehicleWashRecordRow = {
  vehicle_id: string;
  date: string;
  completed_at: string;
};
type VehiclePostponementRow = {
  vehicle_id: string;
  date: string;
  status: VehiclePostponementStatus;
  updated_at: string;
};
type VehicleWashMemoRow = {
  vehicle_id: string;
  date: string;
  memo: string;
  special_note: string;
  updated_at: string;
};
type VehicleWashServiceOverrideRow = {
  vehicle_id: string;
  date: string;
  service: VehicleWashServiceOverride["service"];
  updated_at: string;
};
type VehicleWashRescheduleRow = {
  vehicle_id: string;
  scheduled_date: string;
  rescheduled_date: string;
  updated_at: string;
};
type VehicleWashCancellationRow = {
  vehicle_id: string;
  scheduled_date: string;
  canceled_at: string;
};
type VehicleWashAdditionRow = {
  vehicle_id: string;
  date: string;
  created_at: string;
};
type VehicleScheduleHorizonRow = {
  vehicle_id: string;
  through_date: string;
  updated_at: string;
};

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isArrayOf<T>(
  value: unknown,
  isEntry: (entry: unknown) => entry is T,
): value is T[] {
  return Array.isArray(value) && value.every(isEntry);
}

function hasDuplicateEntries<T>(
  entries: T[],
  keyFor: (entry: T) => string,
): boolean {
  return new Set(entries.map(keyFor)).size !== entries.length;
}

function requiredString(
  value: unknown,
  label: string,
  maximumLength: number,
): string {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.length > maximumLength
  ) {
    throw new ApiError(400, `${label} 입력값이 올바르지 않습니다.`);
  }
  return value.trim();
}

function optionalString(
  value: unknown,
  label: string,
  maximumLength: number,
): string {
  if (typeof value !== "string" || value.length > maximumLength) {
    throw new ApiError(400, `${label} 입력값이 올바르지 않습니다.`);
  }
  return value.trim();
}

function parsePayerNames(value: unknown): string[] {
  if (value === undefined) return [];
  if (
    !Array.isArray(value) ||
    value.length > 20 ||
    !value.every(
      (name) => typeof name === "string" && name.length <= 80,
    )
  ) {
    throw new ApiError(400, "입금자명을 확인해 주세요.");
  }

  const names: string[] = [];
  const normalizedNames = new Set<string>();
  for (const name of value) {
    const trimmedName = name.trim();
    const normalizedName = trimmedName.toLocaleLowerCase();
    if (trimmedName && !normalizedNames.has(normalizedName)) {
      names.push(trimmedName);
      normalizedNames.add(normalizedName);
    }
  }
  return names;
}

function parsePhoneNumber(value: unknown, label: string): string {
  if (typeof value !== "string" || !isMobilePhoneNumber(value)) {
    throw new ApiError(
      400,
      `${label}를 010-0000-0000 형식으로 입력해 주세요.`,
    );
  }
  return normalizePhoneNumber(value);
}

function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function addUtcDays(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function daysBetweenDates(firstDate: string, secondDate: string): number {
  return (
    (new Date(`${firstDate}T00:00:00.000Z`).getTime() -
      new Date(`${secondDate}T00:00:00.000Z`).getTime()) /
    (24 * 60 * 60 * 1000)
  );
}

function currentKoreaDateKey(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Asia/Seoul",
    year: "numeric",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) {
    throw new Error("한국 기준 날짜를 계산할 수 없습니다.");
  }
  return `${year}-${month}-${day}`;
}

function isMonthKey(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
  );
}

function isApartmentName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    APARTMENTS.some((apartment) => apartment.value === value)
  );
}

function isManagementPeriod(value: unknown): value is ManagementPeriod {
  return (
    value === "fourWeeks" ||
    value === "monthly" ||
    value === "eightWeeks" ||
    value === "twoMonths"
  );
}

function isWashFrequency(value: unknown): value is WashFrequency {
  return value === "weekly" || value === "biweekly" || value === "monthly";
}

function isService(value: unknown): value is Service {
  return (
    value === "standard" ||
    value === "interior" ||
    value === "inside-out" ||
    value === "premium"
  );
}

function parseInteriorWashesPerPeriod(
  value: unknown,
  service: unknown,
  isRandomSchedule: boolean,
): InteriorWashesPerPeriod | null {
  if (isRandomSchedule) return null;
  if (service === "inside-out") {
    if (!isInteriorWashesPerPeriod(value)) {
      throw new ApiError(400, "관리 주기당 내부 세차 횟수를 선택해 주세요.");
    }
    return value;
  }
  if (value !== null) {
    throw new ApiError(400, "선택한 세차 종류의 내부 세차 횟수를 확인해 주세요.");
  }
  return null;
}

function parseVehicle(value: unknown): Vehicle {
  if (!isRecord(value)) {
    throw new ApiError(400, "차량 정보 형식이 올바르지 않습니다.");
  }
  if (!isApartmentName(value.apartmentName)) {
    throw new ApiError(400, "아파트를 목록에서 선택해 주세요.");
  }
  const apartmentName = value.apartmentName;
  const apartment = APARTMENTS.find((item) => item.value === apartmentName);
  const apartmentBuilding = requiredString(
    value.apartmentBuilding,
    "아파트 동",
    10,
  );
  const buildingNumber = /^\d+$/.test(apartmentBuilding)
    ? Number(apartmentBuilding)
    : Number.NaN;
  const weekdays = value.weekdays;
  const isRandomSchedule = value.isRandomSchedule === true;
  const monthlyDay =
    value.washFrequency === "monthly"
      ? value.monthlyDay === undefined || value.monthlyDay === null
        ? typeof value.startDate === "string"
          ? Number(value.startDate.slice(8, 10))
          : Number.NaN
        : value.monthlyDay
      : null;
  const interiorWashesPerPeriod = parseInteriorWashesPerPeriod(
    value.interiorWashesPerPeriod,
    value.service,
    isRandomSchedule,
  );
  const payerVehicleId =
    value.payerVehicleId === undefined || value.payerVehicleId === null
      ? null
      : requiredString(value.payerVehicleId, "묶음 차량", 100);
  const ownerPhone =
    typeof value.ownerPhone === "string" && value.ownerPhone.trim() === ""
      ? ""
      : parsePhoneNumber(value.ownerPhone, "차주 연락처");
  const payerPhone = parsePhoneNumber(value.payerPhone, "결제자 연락처");
  const payerNames = parsePayerNames(value.payerNames);
  if (payerVehicleId === null && !ownerPhone) {
    throw new ApiError(
      400,
      "결제 차량으로 등록하려면 차주 연락처를 입력해 주세요.",
    );
  }
  if (
    payerNames.length > 0 &&
    (payerVehicleId !== null || value.paymentMethod !== "transfer")
  ) {
    throw new ApiError(400, "입금자명은 송금 결제 차량에만 등록할 수 있습니다.");
  }
  const paymentMethod =
    payerVehicleId === null && isPaymentMethod(value.paymentMethod)
      ? value.paymentMethod
      : null;
  const billingTiming =
    payerVehicleId === null && isBillingTiming(value.billingTiming)
      ? value.billingTiming
      : null;
  if (
    typeof value.id !== "string" ||
    value.id.length === 0 ||
    value.id.length > 100 ||
    !apartment ||
    !Number.isInteger(buildingNumber) ||
    buildingNumber < apartment.firstBuilding ||
    buildingNumber > apartment.lastBuilding ||
    !Array.isArray(weekdays) ||
    (!isRandomSchedule &&
      value.washFrequency !== "monthly" &&
      weekdays.length === 0) ||
    (isRandomSchedule && weekdays.length > 0) ||
    !weekdays.every(
      (weekday): weekday is string =>
        typeof weekday === "string" && WEEKDAY_NAMES.includes(weekday),
    ) ||
    !isManagementPeriod(value.managementPeriod) ||
    !isWashFrequency(value.washFrequency) ||
    (!isRandomSchedule &&
      value.washFrequency === "monthly" &&
      (!Number.isInteger(monthlyDay) ||
        typeof monthlyDay !== "number" ||
        monthlyDay < 1 ||
        monthlyDay > 31)) ||
    !isService(value.service) ||
    (value.isRandomSchedule !== undefined &&
      typeof value.isRandomSchedule !== "boolean") ||
    !isVehicleSize(value.vehicleSize) ||
    typeof value.vatApplicable !== "boolean" ||
    typeof value.externalCost !== "number" ||
    !Number.isSafeInteger(value.externalCost) ||
    value.externalCost < 0 ||
    typeof value.interiorCost !== "number" ||
    !Number.isSafeInteger(value.interiorCost) ||
    value.interiorCost < 0 ||
    typeof value.discountCost !== "number" ||
    !Number.isSafeInteger(value.discountCost) ||
    value.discountCost < 0 ||
    value.discountCost > value.externalCost + value.interiorCost ||
    (payerVehicleId === null &&
      (!isPaymentMethod(value.paymentMethod) ||
        !isBillingTiming(value.billingTiming))) ||
    (payerVehicleId !== null &&
      (value.paymentMethod !== null ||
        value.billingTiming !== null ||
        value.taxInvoiceRequired)) ||
    typeof value.taxInvoiceRequired !== "boolean" ||
    !isDateKey(value.startDate) ||
    typeof value.createdAt !== "string" ||
    !Number.isFinite(Date.parse(value.createdAt))
  ) {
    throw new ApiError(400, "차량 정보 입력값을 확인해 주세요.");
  }
  if (billingTiming === "automatic_debit" && isRandomSchedule) {
    throw new ApiError(
      400,
      "랜덤 세차 차량은 관리 주기가 없어 자동이체를 사용할 수 없습니다.",
    );
  }
  if (
    billingTiming === "automatic_debit" &&
    value.managementPeriod !== "monthly" &&
    value.managementPeriod !== "twoMonths"
  ) {
    throw new ApiError(
      400,
      "자동이체는 월 단위 또는 2개월 단위 관리 주기만 선택할 수 있습니다.",
    );
  }

  const businessRegistrationNumber = optionalString(
    value.businessRegistrationNumber,
    "사업자등록번호",
    12,
  );
  const taxInvoiceEmail = optionalString(
    value.taxInvoiceEmail,
    "세금계산서 이메일",
    254,
  );
  if (
    value.taxInvoiceRequired &&
    !/^\d{3}-?\d{2}-?\d{5}$/.test(businessRegistrationNumber)
  ) {
    throw new ApiError(400, "사업자등록번호 입력값이 올바르지 않습니다.");
  }
  if (
    value.taxInvoiceRequired &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(taxInvoiceEmail)
  ) {
    throw new ApiError(400, "세금계산서 이메일 입력값이 올바르지 않습니다.");
  }

  return {
    id: value.id,
    isActive: true,
    billingGroupId: null,
    payerVehicleId,
    apartmentName,
    ownerPhone,
    payerPhone,
    payerNames,
    apartmentBuilding,
    parkingFloor: optionalString(value.parkingFloor, "주차 위치", 40),
    plate: requiredString(value.plate, "차량 번호", 30),
    model: requiredString(value.model, "차량 모델", 80),
    vehicleSize: value.vehicleSize,
    color: optionalString(value.color, "차량 색상", 40),
    externalCost: value.externalCost,
    interiorCost: value.interiorCost,
    discountCost: value.discountCost,
    vatApplicable: value.vatApplicable,
    paymentMethod,
    billingTiming,
    taxInvoiceRequired: value.taxInvoiceRequired,
    businessRegistrationNumber: value.taxInvoiceRequired
      ? businessRegistrationNumber
      : "",
    taxInvoiceEmail: value.taxInvoiceRequired ? taxInvoiceEmail : "",
    managementPeriod: value.managementPeriod,
    washFrequency: value.washFrequency,
    isRandomSchedule,
    weekdays,
    monthlyDay:
      typeof monthlyDay === "number" && Number.isInteger(monthlyDay)
        ? monthlyDay
        : null,
    startDate: value.startDate,
    service: value.service,
    interiorWashesPerPeriod,
    note: optionalString(value.note, "요청 사항", 1000),
    createdAt: value.createdAt,
  };
}

function parseEmployee(value: unknown): Employee {
  if (!isRecord(value)) {
    throw new ApiError(400, "직원 정보 형식이 올바르지 않습니다.");
  }
  const apartments = value.assignedApartments;
  const rate = value.payPerVehicle;
  if (
    typeof value.id !== "string" ||
    value.id.length === 0 ||
    value.id.length > 100 ||
    !Array.isArray(apartments) ||
    apartments.length === 0 ||
    !apartments.every(isApartmentName) ||
    new Set(apartments).size !== apartments.length ||
    (rate !== null &&
      (typeof rate !== "number" ||
        !Number.isSafeInteger(rate) ||
        rate < 0)) ||
    typeof value.createdAt !== "string" ||
    !Number.isFinite(Date.parse(value.createdAt))
  ) {
    throw new ApiError(400, "직원 정보 입력값을 확인해 주세요.");
  }

  return {
    id: value.id,
    name: requiredString(value.name, "직원명", 80),
    assignedApartments: apartments,
    payPerVehicle: rate,
    createdAt: value.createdAt,
  };
}

function parseWashLog(value: unknown): WashLog {
  if (!isRecord(value)) {
    throw new ApiError(400, "세차 기록 형식이 올바르지 않습니다.");
  }
  if (
    typeof value.id !== "string" ||
    value.id.length === 0 ||
    value.id.length > 100 ||
    typeof value.employeeId !== "string" ||
    value.employeeId.length === 0 ||
    !isApartmentName(value.apartmentName) ||
    !isDateKey(value.date) ||
    typeof value.count !== "number" ||
    !Number.isSafeInteger(value.count) ||
    value.count < 1 ||
    value.count > 10000
  ) {
    throw new ApiError(400, "세차 기록 입력값을 확인해 주세요.");
  }
  return {
    id: value.id,
    employeeId: value.employeeId,
    apartmentName: value.apartmentName,
    date: value.date,
    count: value.count,
  };
}

function parsePayrollPayment(value: unknown): PayrollPayment {
  if (
    !isRecord(value) ||
    typeof value.employeeId !== "string" ||
    value.employeeId.length === 0 ||
    !isMonthKey(value.month) ||
    !isDateKey(value.paidAt)
  ) {
    throw new ApiError(400, "급여 지급 정보 입력값을 확인해 주세요.");
  }
  return {
    employeeId: value.employeeId,
    month: value.month,
    paidAt: value.paidAt,
  };
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, "요청 본문이 올바른 JSON이 아닙니다.");
  }
}

function parseJsonArray<T>(
  serialized: string,
  isValue: (value: unknown) => value is T,
): T[] {
  const value: unknown = JSON.parse(serialized);
  if (!Array.isArray(value) || !value.every(isValue)) {
    throw new Error("D1에 저장된 목록 데이터가 올바르지 않습니다.");
  }
  return value;
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

async function seedEmployees(database: D1Database): Promise<void> {
  const createdAt = new Date().toISOString();
  await database.batch([
    database
      .prepare(
        "INSERT OR IGNORE INTO employees (id, name, assigned_apartments_json, pay_per_vehicle, created_at) VALUES (?, ?, ?, NULL, ?)",
      )
      .bind(
        "employee-kim-rojin",
        "김로진",
        JSON.stringify(["구월동 롯데", "구월동 힐스테이트"]),
        createdAt,
      ),
    database
      .prepare(
        "INSERT OR IGNORE INTO employees (id, name, assigned_apartments_json, pay_per_vehicle, created_at) VALUES (?, ?, ?, NULL, ?)",
      )
      .bind(
        "employee-choi-mundo",
        "최문도",
        JSON.stringify([
          "송도 그린워크 1차",
          "송도 그린워크 2차",
          "송도 그린워크 3차",
        ]),
        createdAt,
      ),
  ]);
}

async function readState(database: D1Database): Promise<AppState> {
  await seedEmployees(database);
  const [
    vehicles,
    employees,
    logs,
    vehicleWashRecords,
    vehiclePostponements,
    vehicleWashMemos,
    vehicleWashReschedules,
    vehicleScheduleHorizons,
    vehicleWashCancellations,
    vehicleWashAdditions,
    vehicleWashServiceOverrides,
    payments,
  ] =
    await Promise.all([
    database
      .prepare(
        "SELECT id, is_active, billing_group_id, payer_vehicle_id, apartment_name, owner_phone, payer_phone, payer_names_json, apartment_building, parking_floor, plate, model, vehicle_size, color, external_cost, interior_cost, discount_cost, vat_applicable, payment_method, billing_timing, tax_invoice_required, business_registration_number, tax_invoice_email, management_period, wash_frequency, is_random_schedule, weekdays_json, monthly_day, start_date, service, interior_washes_per_period, note, created_at FROM vehicles ORDER BY created_at DESC",
      )
      .all<VehicleRow>(),
    database
      .prepare(
        "SELECT id, name, assigned_apartments_json, pay_per_vehicle, created_at FROM employees ORDER BY created_at, name",
      )
      .all<EmployeeRow>(),
    database
      .prepare(
        "SELECT id, employee_id, apartment_name, date, count FROM wash_logs ORDER BY date DESC",
      )
      .all<WashLogRow>(),
    database
      .prepare(
        "SELECT vehicle_id, date, completed_at FROM vehicle_wash_records ORDER BY date DESC",
      )
      .all<VehicleWashRecordRow>(),
    database
      .prepare(
        "SELECT vehicle_id, date, status, updated_at FROM vehicle_wash_postponements ORDER BY date DESC",
      )
      .all<VehiclePostponementRow>(),
    database
      .prepare(
        "SELECT vehicle_id, date, memo, special_note, updated_at FROM vehicle_wash_memos ORDER BY date DESC",
      )
      .all<VehicleWashMemoRow>(),
    database
      .prepare(
        "SELECT vehicle_id, scheduled_date, rescheduled_date, updated_at FROM vehicle_wash_reschedules ORDER BY rescheduled_date DESC",
      )
      .all<VehicleWashRescheduleRow>(),
    database
      .prepare(
        "SELECT vehicle_id, through_date, updated_at FROM vehicle_schedule_horizons",
      )
      .all<VehicleScheduleHorizonRow>(),
    database
      .prepare(
        "SELECT vehicle_id, scheduled_date, canceled_at FROM vehicle_wash_cancellations ORDER BY scheduled_date DESC",
      )
      .all<VehicleWashCancellationRow>(),
    database
      .prepare(
        "SELECT vehicle_id, date, created_at FROM vehicle_wash_schedule_additions ORDER BY date DESC",
      )
      .all<VehicleWashAdditionRow>(),
    database
      .prepare(
        "SELECT vehicle_id, date, service, updated_at FROM vehicle_wash_service_overrides ORDER BY date DESC",
      )
      .all<VehicleWashServiceOverrideRow>(),
    database
      .prepare(
        "SELECT employee_id, month, paid_at FROM payroll_payments ORDER BY month DESC",
      )
      .all<PaymentRow>(),
  ]);

  const stateVehicles = vehicles.results.map((row) => ({
    id: row.id,
    isActive: row.is_active === 1,
    billingGroupId: row.billing_group_id,
    payerVehicleId: row.payer_vehicle_id,
    apartmentName: row.apartment_name,
    ownerPhone: row.owner_phone,
    payerPhone: row.payer_phone,
    payerNames: parseJsonArray(row.payer_names_json, isString),
    apartmentBuilding: row.apartment_building,
    parkingFloor: row.parking_floor,
    plate: row.plate,
    model: row.model,
    vehicleSize: row.vehicle_size,
    color: row.color,
    externalCost: row.external_cost,
    interiorCost: row.interior_cost,
    discountCost: row.discount_cost,
    vatApplicable: row.vat_applicable === 1,
    paymentMethod: row.payment_method,
    billingTiming: row.billing_timing,
    taxInvoiceRequired: row.tax_invoice_required === 1,
    businessRegistrationNumber: row.business_registration_number,
    taxInvoiceEmail: row.tax_invoice_email,
    managementPeriod: row.management_period,
    washFrequency: row.wash_frequency,
    isRandomSchedule: row.is_random_schedule === 1,
    weekdays: parseJsonArray(row.weekdays_json, isString),
    monthlyDay: row.monthly_day,
    startDate: row.start_date,
    service: row.service,
    interiorWashesPerPeriod: row.interior_washes_per_period,
    note: row.note,
    createdAt: row.created_at,
  }));
  const horizonByVehicleId = new Map(
    vehicleScheduleHorizons.results.map((row) => [
      row.vehicle_id,
      {
        vehicleId: row.vehicle_id,
        throughDate: row.through_date,
        updatedAt: row.updated_at,
      },
    ]),
  );
  const now = new Date().toISOString();
  const today = currentKoreaDateKey();
  const initializedHorizons: VehicleScheduleHorizon[] = [];
  for (const vehicle of stateVehicles) {
    if (vehicle.isRandomSchedule) continue;
    if (horizonByVehicleId.has(vehicle.id)) continue;
    const referenceDate =
      today > vehicle.startDate ? today : vehicle.startDate;
    const periodEnd = getManagementPeriodEndDate(vehicle, referenceDate);
    if (!periodEnd) {
      throw new Error(
        `차량 ${vehicle.id}의 초기 관리 주기 종료일을 계산할 수 없습니다.`,
      );
    }
    const horizon = {
      vehicleId: vehicle.id,
      throughDate: periodEnd,
      updatedAt: now,
    };
    initializedHorizons.push(horizon);
    horizonByVehicleId.set(vehicle.id, horizon);
  }
  if (initializedHorizons.length) {
    await database.batch(
      initializedHorizons.map((horizon) =>
        database
          .prepare(
            "INSERT OR IGNORE INTO vehicle_schedule_horizons (vehicle_id, through_date, updated_at) VALUES (?, ?, ?)",
          )
          .bind(horizon.vehicleId, horizon.throughDate, horizon.updatedAt),
      ),
    );
  }

  return {
    vehicles: stateVehicles,
    employees: employees.results.map((row) => ({
      id: row.id,
      name: row.name,
      assignedApartments: parseJsonArray(
        row.assigned_apartments_json,
        isString,
      ),
      payPerVehicle: row.pay_per_vehicle,
      createdAt: row.created_at,
    })),
    logs: logs.results.map((row) => ({
      id: row.id,
      employeeId: row.employee_id,
      apartmentName: row.apartment_name,
      date: row.date,
      count: row.count,
    })),
    vehicleWashRecords: vehicleWashRecords.results.map((row) => ({
      vehicleId: row.vehicle_id,
      date: row.date,
      completedAt: row.completed_at,
    })),
    vehiclePostponements: vehiclePostponements.results.map((row) => ({
      vehicleId: row.vehicle_id,
      date: row.date,
      status: row.status,
      updatedAt: row.updated_at,
    })),
    vehicleWashMemos: vehicleWashMemos.results.map((row) => ({
      vehicleId: row.vehicle_id,
      date: row.date,
      memo: "",
      specialNote: [
        ...new Set([row.memo.trim(), row.special_note.trim()].filter(Boolean)),
      ].join("\n"),
      updatedAt: row.updated_at,
    })),
    vehicleWashReschedules: vehicleWashReschedules.results.map((row) => ({
      vehicleId: row.vehicle_id,
      scheduledDate: row.scheduled_date,
      rescheduledDate: row.rescheduled_date,
      updatedAt: row.updated_at,
    })),
    vehicleWashCancellations: vehicleWashCancellations.results.map((row) => ({
      vehicleId: row.vehicle_id,
      scheduledDate: row.scheduled_date,
      canceledAt: row.canceled_at,
    })),
    vehicleWashAdditions: vehicleWashAdditions.results.map((row) => ({
      vehicleId: row.vehicle_id,
      date: row.date,
      createdAt: row.created_at,
    })),
    vehicleWashServiceOverrides: vehicleWashServiceOverrides.results.map(
      (row) => ({
        vehicleId: row.vehicle_id,
        date: row.date,
        service: row.service,
        updatedAt: row.updated_at,
      }),
    ),
    vehicleScheduleHorizons: [...horizonByVehicleId.values()],
    payments: payments.results.map((row) => ({
      employeeId: row.employee_id,
      month: row.month,
      paidAt: row.paid_at,
    })),
  };
}

async function handleApiRequest(
  request: Request,
  database: D1Database,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  try {
    if (path === "/api/state" && request.method === "GET") {
      return jsonResponse(await readState(database));
    }

    if (path === "/api/vehicles" && request.method === "POST") {
      const body = await readJson(request);
      const vehicle = parseVehicle(body);
      const initialScheduleStatement = vehicle.isRandomSchedule
        ? database
            .prepare(
              "INSERT INTO vehicle_wash_schedule_additions (vehicle_id, date, created_at) VALUES (?, ?, ?)",
            )
            .bind(vehicle.id, vehicle.startDate, vehicle.createdAt)
        : (() => {
            const initialScheduleThroughDate = getManagementPeriodEndDate(
              vehicle,
              vehicle.startDate,
            );
            if (!initialScheduleThroughDate) {
              throw new ApiError(
                400,
                "첫 관리 주기 종료일을 계산할 수 없습니다.",
              );
            }
            return database
              .prepare(
                "INSERT INTO vehicle_schedule_horizons (vehicle_id, through_date, updated_at) VALUES (?, ?, ?)",
              )
              .bind(
                vehicle.id,
                initialScheduleThroughDate,
                vehicle.createdAt,
              );
          })();
      const linkedVehicleId = vehicle.payerVehicleId;
      if (linkedVehicleId === vehicle.id) {
        throw new ApiError(400, "현재 차량을 결제 차량으로 지정할 수 없습니다.");
      }
      const createVehicleStatement = (
        billingGroupId: string | null,
        payerPhone = vehicle.payerPhone,
      ) =>
        database
          .prepare(
            "INSERT INTO vehicles (id, is_active, billing_group_id, payer_vehicle_id, apartment_name, owner_phone, payer_phone, payer_names_json, apartment_building, parking_floor, plate, model, vehicle_size, color, external_cost, interior_cost, discount_cost, vat_applicable, payment_method, billing_timing, tax_invoice_required, business_registration_number, tax_invoice_email, management_period, wash_frequency, is_random_schedule, weekdays_json, monthly_day, start_date, service, interior_washes_per_period, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            vehicle.id,
            1,
            billingGroupId,
            vehicle.payerVehicleId,
            vehicle.apartmentName,
            vehicle.ownerPhone,
            payerPhone,
            JSON.stringify(vehicle.payerNames),
            vehicle.apartmentBuilding,
            vehicle.parkingFloor,
            vehicle.plate,
            vehicle.model,
            vehicle.vehicleSize,
            vehicle.color,
            vehicle.externalCost,
            vehicle.interiorCost,
            vehicle.discountCost,
            vehicle.vatApplicable ? 1 : 0,
            vehicle.paymentMethod,
            vehicle.billingTiming,
            vehicle.taxInvoiceRequired ? 1 : 0,
            vehicle.businessRegistrationNumber,
            vehicle.taxInvoiceEmail,
            vehicle.managementPeriod,
            vehicle.washFrequency,
            vehicle.isRandomSchedule ? 1 : 0,
            JSON.stringify(vehicle.weekdays),
            vehicle.monthlyDay,
            vehicle.startDate,
            vehicle.service,
            vehicle.interiorWashesPerPeriod,
            vehicle.note,
            vehicle.createdAt,
          );

      if (!linkedVehicleId) {
        await database.batch([
          createVehicleStatement(null),
          initialScheduleStatement,
        ]);
        return jsonResponse({ ok: true, billingGroupId: null }, 201);
      }

      const linkedVehicle = await database
        .prepare(
            "SELECT billing_group_id, payer_vehicle_id, payer_phone, owner_phone, apartment_name, apartment_building FROM vehicles WHERE id = ?",
        )
        .bind(linkedVehicleId)
        .first<{
          billing_group_id: string | null;
          payer_vehicle_id: string | null;
          payer_phone: string;
          owner_phone: string;
            apartment_name: string;
            apartment_building: string;
        }>();
      if (!linkedVehicle) {
        throw new ApiError(404, "결제 차량을 찾을 수 없습니다.");
      }
      if (linkedVehicle.payer_vehicle_id !== null) {
        throw new ApiError(400, "실제 결제 차량을 선택해 주세요.");
      }
      if (
        linkedVehicle.apartment_name !== vehicle.apartmentName ||
        linkedVehicle.apartment_building !== vehicle.apartmentBuilding
      ) {
        throw new ApiError(
          400,
          "묶음 차량은 같은 아파트의 같은 동으로 등록해야 합니다.",
        );
      }
      const payerPhone = parsePhoneNumber(
        linkedVehicle.payer_phone || linkedVehicle.owner_phone,
        "결제 차량 연락처",
      );
      const billingGroupId =
        linkedVehicle.billing_group_id ?? crypto.randomUUID();
      const newVehicleStatement = createVehicleStatement(
        billingGroupId,
        payerPhone,
      );
      if (linkedVehicle.billing_group_id) {
        await database.batch([
          newVehicleStatement,
          initialScheduleStatement,
        ]);
      } else {
        await database.batch([
          database
            .prepare(
              "INSERT INTO vehicle_billing_groups (id, created_at) VALUES (?, ?)",
            )
            .bind(billingGroupId, vehicle.createdAt),
          database
            .prepare("UPDATE vehicles SET billing_group_id = ? WHERE id = ?")
            .bind(billingGroupId, linkedVehicleId),
          newVehicleStatement,
          initialScheduleStatement,
        ]);
      }
      return jsonResponse({ ok: true, billingGroupId }, 201);
    }

    const vehicleMatch = path.match(/^\/api\/vehicles\/([^/]+)$/);
    if (vehicleMatch && request.method === "DELETE") {
      const vehicleId = decodeURIComponent(vehicleMatch[1]);
      const vehicle = await database
        .prepare(
          "SELECT billing_group_id, payer_vehicle_id FROM vehicles WHERE id = ?",
        )
        .bind(vehicleId)
        .first<{
          billing_group_id: string | null;
          payer_vehicle_id: string | null;
        }>();
      if (!vehicle) {
        throw new ApiError(404, "삭제할 차량을 찾을 수 없습니다.");
      }
      const dependents = await database
        .prepare("SELECT COUNT(*) AS count FROM vehicles WHERE payer_vehicle_id = ?")
        .bind(vehicleId)
        .first<{ count: number }>();
      if (dependents && dependents.count > 0) {
        throw new ApiError(
          400,
          "묶음 차량이 연결된 결제 차량은 삭제할 수 없습니다. 먼저 묶음을 해제해 주세요.",
        );
      }

      const remainingGroupVehicles = vehicle.billing_group_id
        ? await database
            .prepare(
              "SELECT COUNT(*) AS count FROM vehicles WHERE billing_group_id = ? AND id != ?",
            )
            .bind(vehicle.billing_group_id, vehicleId)
            .first<{ count: number }>()
        : null;
      await database.batch([
        database
          .prepare("DELETE FROM vehicle_wash_records WHERE vehicle_id = ?")
          .bind(vehicleId),
        database
          .prepare(
            "DELETE FROM vehicle_wash_postponements WHERE vehicle_id = ?",
          )
          .bind(vehicleId),
        database
          .prepare("DELETE FROM vehicle_wash_memos WHERE vehicle_id = ?")
          .bind(vehicleId),
        database
          .prepare(
            "DELETE FROM vehicle_wash_reschedules WHERE vehicle_id = ?",
          )
          .bind(vehicleId),
        database
          .prepare(
            "DELETE FROM vehicle_schedule_horizons WHERE vehicle_id = ?",
          )
          .bind(vehicleId),
        database
          .prepare("DELETE FROM vehicles WHERE id = ?")
          .bind(vehicleId),
        ...(vehicle.billing_group_id && remainingGroupVehicles?.count === 1
          ? [
              database
                .prepare(
                  "UPDATE vehicles SET billing_group_id = NULL WHERE billing_group_id = ? AND id != ?",
                )
                .bind(vehicle.billing_group_id, vehicleId),
            ]
          : []),
        ...(vehicle.billing_group_id &&
        (remainingGroupVehicles?.count ?? 0) <= 1
          ? [
              database
                .prepare("DELETE FROM vehicle_billing_groups WHERE id = ?")
                .bind(vehicle.billing_group_id),
            ]
          : []),
      ]);
      return jsonResponse({ ok: true });
    }

    if (vehicleMatch && request.method === "PUT") {
      const vehicleId = decodeURIComponent(vehicleMatch[1]);
      const body = await readJson(request);
      if (!isRecord(body) || typeof body.isActive !== "boolean") {
        throw new ApiError(400, "차량 세차 상태를 확인해 주세요.");
      }
      const vehicle = parseVehicle(body);
      if (vehicle.id !== vehicleId) {
        throw new ApiError(400, "수정할 차량 정보를 확인해 주세요.");
      }
      const currentVehicle = await database
        .prepare(
          "SELECT billing_group_id, payer_vehicle_id, is_random_schedule, start_date FROM vehicles WHERE id = ?",
        )
        .bind(vehicleId)
        .first<{
          billing_group_id: string | null;
          payer_vehicle_id: string | null;
          is_random_schedule: number;
          start_date: string;
        }>();
      if (!currentVehicle) {
        throw new ApiError(404, "수정할 차량을 찾을 수 없습니다.");
      }
      if (vehicle.payerVehicleId === vehicleId) {
        throw new ApiError(400, "현재 차량을 결제 차량으로 지정할 수 없습니다.");
      }
      if (vehicle.payerVehicleId && currentVehicle.payer_vehicle_id === null) {
        const dependents = await database
          .prepare("SELECT COUNT(*) AS count FROM vehicles WHERE payer_vehicle_id = ?")
          .bind(vehicleId)
          .first<{ count: number }>();
        if (dependents && dependents.count > 0) {
          throw new ApiError(
            400,
            "이 차량을 결제 차량으로 사용하는 묶음 차량을 먼저 다른 결제 차량으로 연결해 주세요.",
          );
        }
      }

      if (
        !vehicle.payerVehicleId &&
        currentVehicle.payer_vehicle_id === null
      ) {
        const dependents = await database
          .prepare(
            "SELECT apartment_name, apartment_building FROM vehicles WHERE payer_vehicle_id = ?",
          )
          .bind(vehicleId)
          .all<{
            apartment_name: string;
            apartment_building: string;
          }>();
        if (
          dependents.results.some(
            (dependent) =>
              dependent.apartment_name !== vehicle.apartmentName ||
              dependent.apartment_building !== vehicle.apartmentBuilding,
          )
        ) {
          throw new ApiError(
            400,
            "묶음 차량은 같은 아파트의 같은 동으로 등록해야 합니다.",
          );
        }
      }

      let payerVehicleGroupId: string | null = null;
      let payerVehicleNeedsGroup = false;
      let payerPhone = vehicle.payerPhone;
      if (vehicle.payerVehicleId) {
        const payerVehicle = await database
          .prepare(
            "SELECT billing_group_id, payer_vehicle_id, payer_phone, owner_phone, apartment_name, apartment_building FROM vehicles WHERE id = ?",
          )
          .bind(vehicle.payerVehicleId)
          .first<{
            billing_group_id: string | null;
            payer_vehicle_id: string | null;
            payer_phone: string;
            owner_phone: string;
            apartment_name: string;
            apartment_building: string;
          }>();
        if (!payerVehicle) {
          throw new ApiError(404, "결제 차량을 찾을 수 없습니다.");
        }
        if (payerVehicle.payer_vehicle_id !== null) {
          throw new ApiError(400, "실제 결제 차량을 선택해 주세요.");
        }
        if (
          payerVehicle.apartment_name !== vehicle.apartmentName ||
          payerVehicle.apartment_building !== vehicle.apartmentBuilding
        ) {
          throw new ApiError(
            400,
            "묶음 차량은 같은 아파트의 같은 동으로 등록해야 합니다.",
          );
        }
        payerVehicleGroupId =
          payerVehicle.billing_group_id ?? crypto.randomUUID();
        payerVehicleNeedsGroup = payerVehicle.billing_group_id === null;
        payerPhone = parsePhoneNumber(
          payerVehicle.payer_phone || payerVehicle.owner_phone,
          "결제 차량 연락처",
        );
      }

      const billingGroupId = vehicle.payerVehicleId
        ? payerVehicleGroupId
        : currentVehicle.payer_vehicle_id
          ? null
          : currentVehicle.billing_group_id;
      const updateVehicleStatement = database
        .prepare(
          "UPDATE vehicles SET is_active = ?, billing_group_id = ?, payer_vehicle_id = ?, apartment_name = ?, owner_phone = ?, payer_phone = ?, payer_names_json = ?, apartment_building = ?, parking_floor = ?, plate = ?, model = ?, vehicle_size = ?, color = ?, external_cost = ?, interior_cost = ?, discount_cost = ?, vat_applicable = ?, payment_method = ?, billing_timing = ?, tax_invoice_required = ?, business_registration_number = ?, tax_invoice_email = ?, management_period = ?, wash_frequency = ?, is_random_schedule = ?, weekdays_json = ?, monthly_day = ?, start_date = ?, service = ?, interior_washes_per_period = ?, note = ? WHERE id = ?",
        )
        .bind(
          body.isActive ? 1 : 0,
          billingGroupId,
          vehicle.payerVehicleId,
          vehicle.apartmentName,
          vehicle.ownerPhone,
          payerPhone,
          JSON.stringify(vehicle.payerNames),
          vehicle.apartmentBuilding,
          vehicle.parkingFloor,
          vehicle.plate,
          vehicle.model,
          vehicle.vehicleSize,
          vehicle.color,
          vehicle.externalCost,
          vehicle.interiorCost,
          vehicle.discountCost,
          vehicle.vatApplicable ? 1 : 0,
          vehicle.paymentMethod,
          vehicle.billingTiming,
          vehicle.taxInvoiceRequired ? 1 : 0,
          vehicle.businessRegistrationNumber,
          vehicle.taxInvoiceEmail,
          vehicle.managementPeriod,
          vehicle.washFrequency,
          vehicle.isRandomSchedule ? 1 : 0,
          JSON.stringify(vehicle.weekdays),
          vehicle.monthlyDay,
          vehicle.startDate,
          vehicle.service,
          vehicle.interiorWashesPerPeriod,
          vehicle.note,
          vehicleId,
        );
      const randomStartDateStatement =
        vehicle.isRandomSchedule &&
        (currentVehicle.is_random_schedule !== 1 ||
          currentVehicle.start_date !== vehicle.startDate)
          ? database
              .prepare(
                "INSERT OR IGNORE INTO vehicle_wash_schedule_additions (vehicle_id, date, created_at) VALUES (?, ?, ?)",
              )
              .bind(vehicleId, vehicle.startDate, new Date().toISOString())
          : null;
      const removeRandomScheduleHorizonStatement =
        vehicle.isRandomSchedule && currentVehicle.is_random_schedule !== 1
          ? database
              .prepare(
                "DELETE FROM vehicle_schedule_horizons WHERE vehicle_id = ?",
              )
              .bind(vehicleId)
          : null;
      const syncPayerPhoneStatement =
        currentVehicle.payer_vehicle_id === null
          ? database
              .prepare(
                "UPDATE vehicles SET payer_phone = ? WHERE payer_vehicle_id = ?",
              )
              .bind(payerPhone, vehicleId)
          : null;

      if (
        vehicle.payerVehicleId &&
        payerVehicleGroupId &&
        payerVehicleNeedsGroup
      ) {
        await database.batch([
          database
            .prepare(
              "INSERT INTO vehicle_billing_groups (id, created_at) VALUES (?, ?)",
            )
            .bind(payerVehicleGroupId, vehicle.createdAt),
          database
            .prepare("UPDATE vehicles SET billing_group_id = ? WHERE id = ?")
            .bind(payerVehicleGroupId, vehicle.payerVehicleId),
          updateVehicleStatement,
          ...(randomStartDateStatement ? [randomStartDateStatement] : []),
          ...(removeRandomScheduleHorizonStatement
            ? [removeRandomScheduleHorizonStatement]
            : []),
          ...(syncPayerPhoneStatement ? [syncPayerPhoneStatement] : []),
        ]);
      } else {
        await database.batch([
          updateVehicleStatement,
          ...(randomStartDateStatement ? [randomStartDateStatement] : []),
          ...(removeRandomScheduleHorizonStatement
            ? [removeRandomScheduleHorizonStatement]
            : []),
          ...(syncPayerPhoneStatement ? [syncPayerPhoneStatement] : []),
        ]);
      }
      return jsonResponse({ ok: true, billingGroupId });
    }

    const vehicleStatusMatch = path.match(/^\/api\/vehicles\/([^/]+)\/status$/);
    if (vehicleStatusMatch && request.method === "PATCH") {
      const vehicleId = decodeURIComponent(vehicleStatusMatch[1]);
      const body = await readJson(request);
      if (!isRecord(body) || typeof body.isActive !== "boolean") {
        throw new ApiError(400, "차량 세차 상태를 확인해 주세요.");
      }
      const result = await database
        .prepare("UPDATE vehicles SET is_active = ? WHERE id = ?")
        .bind(body.isActive ? 1 : 0, vehicleId)
        .run();
      if (result.meta.changes === 0) {
        throw new ApiError(404, "차량을 찾을 수 없습니다.");
      }
      return jsonResponse({ ok: true });
    }

    if (path === "/api/employees" && request.method === "POST") {
      const employee = parseEmployee(await readJson(request));
      await database
        .prepare(
          "INSERT INTO employees (id, name, assigned_apartments_json, pay_per_vehicle, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(
          employee.id,
          employee.name,
          JSON.stringify(employee.assignedApartments),
          employee.payPerVehicle,
          employee.createdAt,
        )
        .run();
      return jsonResponse({ ok: true }, 201);
    }

    const rateMatch = path.match(/^\/api\/employees\/([^/]+)\/rate$/);
    if (rateMatch && request.method === "PATCH") {
      const employeeId = decodeURIComponent(rateMatch[1]);
      const body = await readJson(request);
      if (
        !isRecord(body) ||
        typeof body.payPerVehicle !== "number" ||
        !Number.isSafeInteger(body.payPerVehicle) ||
        body.payPerVehicle < 0
      ) {
        throw new ApiError(400, "차량 1대당 급여를 0원 이상의 정수로 입력해 주세요.");
      }
      const result = await database
        .prepare("UPDATE employees SET pay_per_vehicle = ? WHERE id = ?")
        .bind(body.payPerVehicle, employeeId)
        .run();
      if (result.meta.changes === 0) {
        throw new ApiError(404, "직원을 찾을 수 없습니다.");
      }
      return jsonResponse({ ok: true });
    }

    if (path === "/api/wash-logs" && request.method === "PUT") {
      const log = parseWashLog(await readJson(request));
      const employee = await database
        .prepare("SELECT assigned_apartments_json FROM employees WHERE id = ?")
        .bind(log.employeeId)
        .first<{ assigned_apartments_json: string }>();
      if (!employee) {
        throw new ApiError(404, "직원을 찾을 수 없습니다.");
      }
      const assignedApartments = parseJsonArray(
        employee.assigned_apartments_json,
        isString,
      );
      if (!assignedApartments.includes(log.apartmentName)) {
        throw new ApiError(400, "직원에게 배정되지 않은 아파트입니다.");
      }
      const saved = await database
        .prepare(
          "INSERT INTO wash_logs (id, employee_id, apartment_name, date, count) VALUES (?, ?, ?, ?, ?) ON CONFLICT(employee_id, apartment_name, date) DO UPDATE SET count = excluded.count RETURNING id, employee_id, apartment_name, date, count",
        )
        .bind(
          log.id,
          log.employeeId,
          log.apartmentName,
          log.date,
          log.count,
        )
        .first<WashLogRow>();
      if (!saved) {
        throw new Error("저장한 세차 기록을 다시 읽지 못했습니다.");
      }
      return jsonResponse({
        id: saved.id,
        employeeId: saved.employee_id,
        apartmentName: saved.apartment_name,
        date: saved.date,
        count: saved.count,
      });
    }

    if (
      path === "/api/vehicle-wash-status" &&
      request.method === "PUT"
    ) {
      const body = await readJson(request);
      if (
        !isRecord(body) ||
        typeof body.vehicleId !== "string" ||
        body.vehicleId.length === 0 ||
        body.vehicleId.length > 100 ||
        !isDateKey(body.date) ||
        !isVehicleWashStatus(body.status) ||
        (body.memo !== undefined &&
          (typeof body.memo !== "string" || body.memo.length > 10001))
      ) {
        throw new ApiError(400, "차량과 세차 상태를 확인해 주세요.");
      }
      const vehicle = await database
        .prepare("SELECT id FROM vehicles WHERE id = ?")
        .bind(body.vehicleId)
        .first<{ id: string }>();
      if (!vehicle) {
        throw new ApiError(404, "차량을 찾을 수 없습니다.");
      }
      const canceledSchedule = await database
        .prepare(
          "SELECT scheduled_date FROM vehicle_wash_cancellations WHERE vehicle_id = ? AND scheduled_date = ?",
        )
        .bind(body.vehicleId, body.date)
        .first<{ scheduled_date: string }>();
      // A canceled root date may still host a different active rescheduled occurrence.
      const activeRescheduledOccurrence = await database
        .prepare(
          "SELECT reschedule.scheduled_date FROM vehicle_wash_reschedules AS reschedule WHERE reschedule.vehicle_id = ? AND reschedule.rescheduled_date = ? AND NOT EXISTS (SELECT 1 FROM vehicle_wash_cancellations AS cancellation WHERE cancellation.vehicle_id = reschedule.vehicle_id AND cancellation.scheduled_date = reschedule.scheduled_date) LIMIT 1",
        )
        .bind(body.vehicleId, body.date)
        .first<{ scheduled_date: string }>();
      if (canceledSchedule && !activeRescheduledOccurrence) {
        throw new ApiError(409, "삭제된 세차 일정의 상태는 변경할 수 없습니다.");
      }

      const updatedAt = new Date().toISOString();
      if (body.status === "completed") {
        await database.batch([
          database
            .prepare(
              "INSERT INTO vehicle_wash_records (vehicle_id, date, completed_at) VALUES (?, ?, ?) ON CONFLICT(vehicle_id, date) DO UPDATE SET completed_at = excluded.completed_at",
            )
            .bind(body.vehicleId, body.date, updatedAt),
          database
            .prepare(
              "DELETE FROM vehicle_wash_postponements WHERE vehicle_id = ? AND date = ?",
            )
            .bind(body.vehicleId, body.date),
        ]);
      } else if (body.status === "scheduled") {
        await database.batch([
          database
            .prepare(
              "DELETE FROM vehicle_wash_records WHERE vehicle_id = ? AND date = ?",
            )
            .bind(body.vehicleId, body.date),
          database
            .prepare(
              "DELETE FROM vehicle_wash_postponements WHERE vehicle_id = ? AND date = ?",
            )
            .bind(body.vehicleId, body.date),
        ]);
      } else {
        const statements = [
          database
            .prepare(
              "DELETE FROM vehicle_wash_records WHERE vehicle_id = ? AND date = ?",
            )
            .bind(body.vehicleId, body.date),
          database
            .prepare(
              "INSERT INTO vehicle_wash_postponements (vehicle_id, date, status, memo, updated_at) VALUES (?, ?, ?, '', ?) ON CONFLICT(vehicle_id, date) DO UPDATE SET status = excluded.status, memo = '', updated_at = excluded.updated_at",
            )
            .bind(
              body.vehicleId,
              body.date,
              body.status,
              updatedAt,
            ),
        ];
        if (
          (body.status === "postponed" ||
            body.status === "postponed_completed") &&
          typeof body.memo === "string"
        ) {
          const memo = body.memo.trim();
          statements.push(
            memo
              ? database
                  .prepare(
                    "INSERT INTO vehicle_wash_memos (vehicle_id, date, memo, special_note, updated_at) VALUES (?, ?, '', ?, ?) ON CONFLICT(vehicle_id, date) DO UPDATE SET memo = '', special_note = excluded.special_note, updated_at = excluded.updated_at",
                  )
                  .bind(body.vehicleId, body.date, memo, updatedAt)
              : database
                  .prepare(
                    "DELETE FROM vehicle_wash_memos WHERE vehicle_id = ? AND date = ?",
                  )
                  .bind(body.vehicleId, body.date),
          );
        }
        await database.batch(statements);
      }
      const result: VehicleWashStatusResult = {
        vehicleId: body.vehicleId,
        date: body.date,
        status: body.status,
        updatedAt,
      };
      return jsonResponse(result);
    }

    if (
      path === "/api/vehicle-wash-memos" &&
      request.method === "PUT"
    ) {
      const body = await readJson(request);
      if (
        !isRecord(body) ||
        typeof body.vehicleId !== "string" ||
        body.vehicleId.length === 0 ||
        body.vehicleId.length > 100 ||
        !isDateKey(body.date)
      ) {
        throw new ApiError(400, "특이 사항을 확인해 주세요. (10,001자 이내)");
      }
      const memoValue = body.memo;
      const specialNoteValue = body.specialNote;
      const hasMemo = typeof memoValue === "string";
      const hasSpecialNote = typeof specialNoteValue === "string";
      if (
        (!hasMemo && !hasSpecialNote) ||
        (memoValue !== undefined &&
          (typeof memoValue !== "string" || memoValue.length > 10001)) ||
        (specialNoteValue !== undefined &&
          (typeof specialNoteValue !== "string" ||
            specialNoteValue.length > 10001))
      ) {
        throw new ApiError(400, "특이 사항을 확인해 주세요. (10,001자 이내)");
      }
      const vehicle = await database
        .prepare("SELECT id FROM vehicles WHERE id = ?")
        .bind(body.vehicleId)
        .first<{ id: string }>();
      if (!vehicle) {
        throw new ApiError(404, "차량을 찾을 수 없습니다.");
      }
      const canceledSchedule = await database
        .prepare(
          "SELECT scheduled_date FROM vehicle_wash_cancellations WHERE vehicle_id = ? AND scheduled_date = ?",
        )
        .bind(body.vehicleId, body.date)
        .first<{ scheduled_date: string }>();
      if (canceledSchedule) {
        throw new ApiError(409, "삭제된 세차 일정에는 특이 사항을 추가할 수 없습니다.");
      }

      const specialNote = [
        ...new Set(
          [
            ...(hasMemo ? [memoValue.trim()] : []),
            ...(hasSpecialNote ? [specialNoteValue.trim()] : []),
          ].filter(Boolean),
        ),
      ].join("\n");
      if (specialNote.length > 10001) {
        throw new ApiError(400, "특이 사항을 확인해 주세요. (10,001자 이내)");
      }
      const updatedAt = new Date().toISOString();
      if (specialNote) {
        await database
          .prepare(
            "INSERT INTO vehicle_wash_memos (vehicle_id, date, memo, special_note, updated_at) VALUES (?, ?, '', ?, ?) ON CONFLICT(vehicle_id, date) DO UPDATE SET memo = '', special_note = excluded.special_note, updated_at = excluded.updated_at",
          )
          .bind(body.vehicleId, body.date, specialNote, updatedAt)
          .run();
      } else {
        await database
          .prepare(
            "DELETE FROM vehicle_wash_memos WHERE vehicle_id = ? AND date = ?",
          )
          .bind(body.vehicleId, body.date)
          .run();
      }

      const result: VehicleWashMemo = {
        vehicleId: body.vehicleId,
        date: body.date,
        memo: "",
        specialNote,
        updatedAt,
      };
      return jsonResponse(result);
    }

    if (
      path === "/api/vehicle-wash-service-overrides" &&
      request.method === "PUT"
    ) {
      const body = await readJson(request);
      if (
        !isRecord(body) ||
        typeof body.vehicleId !== "string" ||
        body.vehicleId.length === 0 ||
        body.vehicleId.length > 100 ||
        !isDateKey(body.date) ||
        (body.service !== "standard" &&
          body.service !== "interior" &&
          body.service !== "inside-out" &&
          body.service !== "simple")
      ) {
        throw new ApiError(400, "차량 날짜와 세차 종류를 확인해 주세요.");
      }
      const vehicle = await database
        .prepare("SELECT id FROM vehicles WHERE id = ?")
        .bind(body.vehicleId)
        .first<{ id: string }>();
      if (!vehicle) {
        throw new ApiError(404, "차량을 찾을 수 없습니다.");
      }
      const canceledSchedule = await database
        .prepare(
          "SELECT scheduled_date FROM vehicle_wash_cancellations WHERE vehicle_id = ? AND scheduled_date = ?",
        )
        .bind(body.vehicleId, body.date)
        .first<{ scheduled_date: string }>();
      if (canceledSchedule) {
        throw new ApiError(
          409,
          "삭제된 세차 일정에는 세차 종류를 지정할 수 없습니다.",
        );
      }

      const updatedAt = new Date().toISOString();
      await database
        .prepare(
          "INSERT INTO vehicle_wash_service_overrides (vehicle_id, date, service, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(vehicle_id, date) DO UPDATE SET service = excluded.service, updated_at = excluded.updated_at",
        )
        .bind(body.vehicleId, body.date, body.service, updatedAt)
        .run();
      const result: VehicleWashServiceOverride = {
        vehicleId: body.vehicleId,
        date: body.date,
        service: body.service,
        updatedAt,
      };
      return jsonResponse(result);
    }

    if (
      path === "/api/vehicle-schedule-horizons" &&
      request.method === "PUT"
    ) {
      const body = await readJson(request);
      if (
        !isRecord(body) ||
        typeof body.vehicleId !== "string" ||
        body.vehicleId.length === 0 ||
        body.vehicleId.length > 100 ||
        !isDateKey(body.throughDate)
      ) {
        throw new ApiError(400, "차량 일정 범위를 확인해 주세요.");
      }

      const vehicle = await database
        .prepare(
          "SELECT id, is_random_schedule FROM vehicles WHERE id = ?",
        )
        .bind(body.vehicleId)
        .first<{
          id: string;
          is_random_schedule: number;
        }>();
      if (!vehicle) {
        throw new ApiError(404, "차량을 찾을 수 없습니다.");
      }
      if (vehicle.is_random_schedule === 1) {
        throw new ApiError(400, "랜덤 세차 차량은 관리 주기 범위를 추가할 수 없습니다.");
      }
      const horizon = await database
        .prepare(
          "SELECT through_date, updated_at FROM vehicle_schedule_horizons WHERE vehicle_id = ?",
        )
        .bind(body.vehicleId)
        .first<{ through_date: string; updated_at: string }>();
      if (!horizon) {
        throw new ApiError(409, "차량 일정 범위를 찾을 수 없습니다.");
      }
      if (body.throughDate < horizon.through_date) {
        throw new ApiError(400, "기존 관리 주기 일정 범위보다 앞설 수 없습니다.");
      }
      if (body.throughDate === horizon.through_date) {
        return jsonResponse({
          vehicleId: body.vehicleId,
          throughDate: horizon.through_date,
          updatedAt: horizon.updated_at,
        } satisfies VehicleScheduleHorizon);
      }

      const updatedAt = new Date().toISOString();
      const updateResult = await database
        .prepare(
          "UPDATE vehicle_schedule_horizons SET through_date = ?, updated_at = ? WHERE vehicle_id = ? AND through_date = ?",
        )
        .bind(
          body.throughDate,
          updatedAt,
          body.vehicleId,
          horizon.through_date,
        )
        .run();
      if (updateResult.meta.changes !== 1) {
        throw new ApiError(409, "일정 범위가 이미 변경되었습니다. 다시 불러와 주세요.");
      }

      return jsonResponse({
        vehicleId: body.vehicleId,
        throughDate: body.throughDate,
        updatedAt,
      } satisfies VehicleScheduleHorizon);
    }

    if (
      path === "/api/vehicle-schedule-backup-overwrite" &&
      request.method === "PUT"
    ) {
      const body = await readJson(request);
      if (!isRecord(body)) {
        throw new ApiError(400, "백업 일정 데이터 형식이 올바르지 않습니다.");
      }
      const vehicle = parseVehicle(body.vehicle);
      if (vehicle.isRandomSchedule) {
        throw new ApiError(
          400,
          "랜덤 세차 차량의 일정은 백업 일정 덮어쓰기로 복원할 수 없습니다.",
        );
      }
      const rawHorizon = body.scheduleHorizon;
      if (
        !isRecord(rawHorizon) ||
        rawHorizon.vehicleId !== vehicle.id ||
        !isDateKey(rawHorizon.throughDate) ||
        typeof rawHorizon.updatedAt !== "string" ||
        rawHorizon.throughDate < vehicle.startDate
      ) {
        throw new ApiError(400, "백업의 관리 주기 범위를 확인해 주세요.");
      }
      const isVehicleEntry = (
        entry: unknown,
      ): entry is Record<string, unknown> =>
        isRecord(entry) && entry.vehicleId === vehicle.id;
      const vehicleWashRecords = body.vehicleWashRecords;
      const vehiclePostponements = body.vehiclePostponements;
      const vehicleWashMemos = body.vehicleWashMemos;
      const vehicleWashReschedules = body.vehicleWashReschedules;
      const vehicleWashCancellations = body.vehicleWashCancellations;
      const vehicleWashAdditions = body.vehicleWashAdditions;
      const vehicleWashServiceOverrides = body.vehicleWashServiceOverrides;
      if (
        !isArrayOf(
          vehicleWashRecords,
          (entry): entry is VehicleWashRecord =>
            isVehicleEntry(entry) &&
            isDateKey(entry.date) &&
            typeof entry.completedAt === "string",
        ) ||
        !isArrayOf(
          vehiclePostponements,
          (entry): entry is VehiclePostponementRecord =>
            isVehicleEntry(entry) &&
            isDateKey(entry.date) &&
            (entry.status === "postponed" ||
              entry.status === "postponed_completed") &&
            typeof entry.updatedAt === "string",
        ) ||
        !isArrayOf(
          vehicleWashMemos,
          (entry): entry is VehicleWashMemo =>
            isVehicleEntry(entry) &&
            isDateKey(entry.date) &&
            typeof entry.memo === "string" &&
            entry.memo.length <= 10000 &&
            typeof entry.specialNote === "string" &&
            entry.specialNote.length <= 10000 &&
            typeof entry.updatedAt === "string",
        ) ||
        !isArrayOf(
          vehicleWashReschedules,
          (entry): entry is VehicleWashReschedule =>
            isVehicleEntry(entry) &&
            isDateKey(entry.scheduledDate) &&
            isDateKey(entry.rescheduledDate) &&
            typeof entry.updatedAt === "string",
        ) ||
        !isArrayOf(
          vehicleWashCancellations,
          (entry): entry is VehicleWashCancellation =>
            isVehicleEntry(entry) &&
            isDateKey(entry.scheduledDate) &&
            typeof entry.canceledAt === "string",
        ) ||
        !isArrayOf(
          vehicleWashAdditions,
          (entry): entry is VehicleWashAddition =>
            isVehicleEntry(entry) &&
            isDateKey(entry.date) &&
            typeof entry.createdAt === "string",
        ) ||
        !isArrayOf(
          vehicleWashServiceOverrides,
          (entry): entry is VehicleWashServiceOverride =>
            isVehicleEntry(entry) &&
            isDateKey(entry.date) &&
            (entry.service === "standard" ||
              entry.service === "interior" ||
              entry.service === "inside-out" ||
              entry.service === "simple") &&
            typeof entry.updatedAt === "string",
        )
      ) {
        throw new ApiError(400, "백업의 차량 세차 일정 데이터 형식이 올바르지 않습니다.");
      }
      const statusDates = [
        ...vehicleWashRecords.map((record) => record.date),
        ...vehiclePostponements.map((record) => record.date),
      ];
      if (
        hasDuplicateEntries(vehicleWashRecords, (record) => record.date) ||
        hasDuplicateEntries(
          vehiclePostponements,
          (record) => record.date,
        ) ||
        new Set(statusDates).size !== statusDates.length ||
        hasDuplicateEntries(vehicleWashMemos, (memo) => memo.date) ||
        hasDuplicateEntries(
          vehicleWashReschedules,
          (reschedule) => reschedule.scheduledDate,
        ) ||
        hasDuplicateEntries(
          vehicleWashReschedules,
          (reschedule) => reschedule.rescheduledDate,
        ) ||
        hasDuplicateEntries(
          vehicleWashCancellations,
          (cancellation) => cancellation.scheduledDate,
        ) ||
        hasDuplicateEntries(
          vehicleWashAdditions,
          (addition) => addition.date,
        ) ||
        vehicleWashAdditions.some((addition) =>
          vehicleWashCancellations.some(
            (cancellation) =>
              cancellation.scheduledDate === addition.date,
          ),
        ) ||
        hasDuplicateEntries(
          vehicleWashServiceOverrides,
          (override) => override.date,
        )
      ) {
        throw new ApiError(400, "백업의 차량 세차 일정에 중복된 항목이 있습니다.");
      }
      const currentVehicle = await database
        .prepare("SELECT id FROM vehicles WHERE id = ?")
        .bind(vehicle.id)
        .first<{ id: string }>();
      if (!currentVehicle) {
        throw new ApiError(404, "덮어쓸 차량을 찾을 수 없습니다.");
      }

      const scheduleHorizon: VehicleScheduleHorizon = {
        vehicleId: vehicle.id,
        throughDate: rawHorizon.throughDate,
        updatedAt: rawHorizon.updatedAt,
      };
      const statements = [
        database
          .prepare(
            "UPDATE vehicles SET is_active = ?, management_period = ?, wash_frequency = ?, is_random_schedule = ?, weekdays_json = ?, monthly_day = ?, start_date = ?, service = ?, interior_washes_per_period = ? WHERE id = ?",
          )
          .bind(
            vehicle.isActive ? 1 : 0,
            vehicle.managementPeriod,
            vehicle.washFrequency,
            vehicle.isRandomSchedule ? 1 : 0,
            JSON.stringify(vehicle.weekdays),
            vehicle.monthlyDay,
            vehicle.startDate,
            vehicle.service,
            vehicle.interiorWashesPerPeriod,
            vehicle.id,
          ),
        database
          .prepare("DELETE FROM vehicle_wash_records WHERE vehicle_id = ?")
          .bind(vehicle.id),
        database
          .prepare(
            "DELETE FROM vehicle_wash_postponements WHERE vehicle_id = ?",
          )
          .bind(vehicle.id),
        database
          .prepare("DELETE FROM vehicle_wash_memos WHERE vehicle_id = ?")
          .bind(vehicle.id),
        database
          .prepare(
            "DELETE FROM vehicle_wash_reschedules WHERE vehicle_id = ?",
          )
          .bind(vehicle.id),
        database
          .prepare(
            "DELETE FROM vehicle_wash_cancellations WHERE vehicle_id = ?",
          )
          .bind(vehicle.id),
        database
          .prepare(
            "DELETE FROM vehicle_wash_schedule_additions WHERE vehicle_id = ?",
          )
          .bind(vehicle.id),
        database
          .prepare(
            "DELETE FROM vehicle_wash_service_overrides WHERE vehicle_id = ?",
          )
          .bind(vehicle.id),
        database
          .prepare(
            "INSERT INTO vehicle_schedule_horizons (vehicle_id, through_date, updated_at) VALUES (?, ?, ?) ON CONFLICT(vehicle_id) DO UPDATE SET through_date = excluded.through_date, updated_at = excluded.updated_at",
          )
          .bind(
            scheduleHorizon.vehicleId,
            scheduleHorizon.throughDate,
            scheduleHorizon.updatedAt,
          ),
        database
          .prepare(
            "INSERT INTO vehicle_wash_records (vehicle_id, date, completed_at) SELECT ?, json_extract(value, '$.date'), json_extract(value, '$.completedAt') FROM json_each(?)",
          )
          .bind(vehicle.id, JSON.stringify(vehicleWashRecords)),
        database
          .prepare(
            "INSERT INTO vehicle_wash_postponements (vehicle_id, date, status, memo, updated_at) SELECT ?, json_extract(value, '$.date'), json_extract(value, '$.status'), '', json_extract(value, '$.updatedAt') FROM json_each(?)",
          )
          .bind(vehicle.id, JSON.stringify(vehiclePostponements)),
        database
          .prepare(
            "INSERT INTO vehicle_wash_memos (vehicle_id, date, memo, special_note, updated_at) SELECT ?, json_extract(value, '$.date'), json_extract(value, '$.memo'), json_extract(value, '$.specialNote'), json_extract(value, '$.updatedAt') FROM json_each(?)",
          )
          .bind(vehicle.id, JSON.stringify(vehicleWashMemos)),
        database
          .prepare(
            "INSERT INTO vehicle_wash_reschedules (vehicle_id, scheduled_date, rescheduled_date, updated_at) SELECT ?, json_extract(value, '$.scheduledDate'), json_extract(value, '$.rescheduledDate'), json_extract(value, '$.updatedAt') FROM json_each(?)",
          )
          .bind(vehicle.id, JSON.stringify(vehicleWashReschedules)),
        database
          .prepare(
            "INSERT INTO vehicle_wash_cancellations (vehicle_id, scheduled_date, canceled_at) SELECT ?, json_extract(value, '$.scheduledDate'), json_extract(value, '$.canceledAt') FROM json_each(?)",
          )
          .bind(vehicle.id, JSON.stringify(vehicleWashCancellations)),
        database
          .prepare(
            "INSERT INTO vehicle_wash_schedule_additions (vehicle_id, date, created_at) SELECT ?, json_extract(value, '$.date'), json_extract(value, '$.createdAt') FROM json_each(?)",
          )
          .bind(vehicle.id, JSON.stringify(vehicleWashAdditions)),
        database
          .prepare(
            "INSERT INTO vehicle_wash_service_overrides (vehicle_id, date, service, updated_at) SELECT ?, json_extract(value, '$.date'), json_extract(value, '$.service'), json_extract(value, '$.updatedAt') FROM json_each(?)",
          )
          .bind(vehicle.id, JSON.stringify(vehicleWashServiceOverrides)),
      ];
      await database.batch(statements);
      return jsonResponse({ ok: true });
    }

    if (
      path === "/api/vehicle-wash-schedule-additions" &&
      request.method === "POST"
    ) {
      const body = await readJson(request);
      if (
        !isRecord(body) ||
        typeof body.vehicleId !== "string" ||
        body.vehicleId.length === 0 ||
        body.vehicleId.length > 100 ||
        !isDateKey(body.date)
      ) {
        throw new ApiError(400, "차량과 세차 날짜를 확인해 주세요.");
      }

      const vehicle = await database
        .prepare(
          "SELECT id, is_active, wash_frequency, is_random_schedule, start_date, weekdays_json, monthly_day FROM vehicles WHERE id = ?",
        )
        .bind(body.vehicleId)
        .first<{
          id: string;
          is_active: number;
          wash_frequency: WashFrequency;
          is_random_schedule: number;
          start_date: string;
          weekdays_json: string;
          monthly_day: number | null;
        }>();
      if (!vehicle) {
        throw new ApiError(404, "차량을 찾을 수 없습니다.");
      }
      if (vehicle.is_active !== 1) {
        throw new ApiError(400, "세차 중단 차량의 일정은 추가할 수 없습니다.");
      }
      const horizon = await database
        .prepare(
          "SELECT through_date FROM vehicle_schedule_horizons WHERE vehicle_id = ?",
        )
        .bind(body.vehicleId)
        .first<{ through_date: string }>();
      if (!horizon && vehicle.is_random_schedule !== 1) {
        throw new ApiError(
          409,
          "차량 일정 범위를 불러오지 못했습니다. 다시 불러와 주세요.",
        );
      }

      const scheduleVehicle = {
        id: vehicle.id,
        isActive: true,
        startDate: vehicle.start_date,
        washFrequency: vehicle.wash_frequency,
        isRandomSchedule: vehicle.is_random_schedule === 1,
        weekdays: parseJsonArray(vehicle.weekdays_json, isString),
        monthlyDay: vehicle.monthly_day,
      };
      const [rescheduleRows, cancellationRows, additionRows] =
        await Promise.all([
          database
            .prepare(
              "SELECT vehicle_id, scheduled_date, rescheduled_date, updated_at FROM vehicle_wash_reschedules WHERE vehicle_id = ?",
            )
            .bind(body.vehicleId)
            .all<VehicleWashRescheduleRow>(),
          database
            .prepare(
              "SELECT vehicle_id, scheduled_date, canceled_at FROM vehicle_wash_cancellations WHERE vehicle_id = ?",
            )
            .bind(body.vehicleId)
            .all<VehicleWashCancellationRow>(),
          database
            .prepare(
              "SELECT vehicle_id, date, created_at FROM vehicle_wash_schedule_additions WHERE vehicle_id = ?",
            )
            .bind(body.vehicleId)
            .all<VehicleWashAdditionRow>(),
        ]);
      const reschedules: VehicleWashReschedule[] =
        rescheduleRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          scheduledDate: row.scheduled_date,
          rescheduledDate: row.rescheduled_date,
          updatedAt: row.updated_at,
        }));
      const cancellations: VehicleWashCancellation[] =
        cancellationRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          scheduledDate: row.scheduled_date,
          canceledAt: row.canceled_at,
        }));
      const additions: VehicleWashAddition[] = additionRows.results.map(
        (row) => ({
          vehicleId: row.vehicle_id,
          date: row.date,
          createdAt: row.created_at,
        }),
      );
      if (additions.some((addition) => addition.date === body.date)) {
        throw new ApiError(
          409,
          "해당 날짜를 기준으로 추가된 일정이 이미 있습니다.",
        );
      }
      if (
        isVehicleScheduledOnDate(
          scheduleVehicle,
          body.date,
          reschedules,
          horizon?.through_date,
          cancellations,
          additions,
        )
      ) {
        throw new ApiError(409, "해당 날짜에 이미 세차 일정이 있습니다.");
      }

      const createdAt = new Date().toISOString();
      await database.batch([
        database
          .prepare(
            "DELETE FROM vehicle_wash_cancellations WHERE vehicle_id = ? AND scheduled_date = ?",
          )
          .bind(body.vehicleId, body.date),
        database
          .prepare(
            "INSERT INTO vehicle_wash_schedule_additions (vehicle_id, date, created_at) VALUES (?, ?, ?)",
          )
          .bind(body.vehicleId, body.date, createdAt),
      ]);

      return jsonResponse({
        vehicleId: body.vehicleId,
        date: body.date,
        createdAt,
      } satisfies VehicleWashAddition);
    }

    if (
      path === "/api/vehicle-schedule-horizons/add-one" &&
      request.method === "POST"
    ) {
      throw new ApiError(410, "세차 일정 추가 API가 변경되었습니다.");
    }

    if (
      path === "/api/vehicle-schedule-horizons/extend" &&
      request.method === "POST"
    ) {
      const body = await readJson(request);
      if (
        !isRecord(body) ||
        typeof body.vehicleId !== "string" ||
        body.vehicleId.length === 0 ||
        body.vehicleId.length > 100
      ) {
        throw new ApiError(400, "차량 정보를 확인해 주세요.");
      }

      const vehicle = await database
        .prepare(
          "SELECT id, is_active, management_period, wash_frequency, is_random_schedule, weekdays_json, monthly_day, start_date FROM vehicles WHERE id = ?",
        )
        .bind(body.vehicleId)
        .first<{
          id: string;
          is_active: number;
          management_period: ManagementPeriod;
          wash_frequency: WashFrequency;
          is_random_schedule: number;
          weekdays_json: string;
          monthly_day: number | null;
          start_date: string;
        }>();
      if (!vehicle) {
        throw new ApiError(404, "차량을 찾을 수 없습니다.");
      }
      if (vehicle.is_active !== 1) {
        throw new ApiError(400, "세차 중단 차량의 일정은 추가할 수 없습니다.");
      }
      if (vehicle.is_random_schedule === 1) {
        throw new ApiError(400, "랜덤 세차 차량에는 관리 주기 일정을 추가할 수 없습니다.");
      }
      const horizon = await database
        .prepare(
          "SELECT through_date FROM vehicle_schedule_horizons WHERE vehicle_id = ?",
        )
        .bind(body.vehicleId)
        .first<{ through_date: string }>();
      if (!horizon) {
        throw new ApiError(
          409,
          "차량 일정 범위를 불러오지 못했습니다. 다시 불러와 주세요.",
        );
      }

      const [rescheduleRows, cancellationRows, additionRows] =
        await Promise.all([
          database
            .prepare(
              "SELECT vehicle_id, scheduled_date, rescheduled_date, updated_at FROM vehicle_wash_reschedules WHERE vehicle_id = ?",
            )
            .bind(body.vehicleId)
            .all<VehicleWashRescheduleRow>(),
          database
            .prepare(
              "SELECT vehicle_id, scheduled_date, canceled_at FROM vehicle_wash_cancellations WHERE vehicle_id = ?",
            )
            .bind(body.vehicleId)
            .all<VehicleWashCancellationRow>(),
          database
            .prepare(
              "SELECT vehicle_id, date, created_at FROM vehicle_wash_schedule_additions WHERE vehicle_id = ?",
            )
            .bind(body.vehicleId)
            .all<VehicleWashAdditionRow>(),
        ]);
      const reschedules: VehicleWashReschedule[] = rescheduleRows.results.map(
        (row) => ({
          vehicleId: row.vehicle_id,
          scheduledDate: row.scheduled_date,
          rescheduledDate: row.rescheduled_date,
          updatedAt: row.updated_at,
        }),
      );
      const cancellations: VehicleWashCancellation[] =
        cancellationRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          scheduledDate: row.scheduled_date,
          canceledAt: row.canceled_at,
        }));
      const additions: VehicleWashAddition[] = additionRows.results.map(
        (row) => ({
          vehicleId: row.vehicle_id,
          date: row.date,
          createdAt: row.created_at,
        }),
      );
      const vehicleSchedule = {
        id: vehicle.id,
        isActive: vehicle.is_active === 1,
        managementPeriod: vehicle.management_period,
        washFrequency: vehicle.wash_frequency,
        isRandomSchedule: vehicle.is_random_schedule === 1,
        weekdays: parseJsonArray(vehicle.weekdays_json, isString),
        monthlyDay: vehicle.monthly_day,
        startDate: vehicle.start_date,
      };
      let latestActiveDate: string | null = null;
      const activeExceptionDates = [
        ...reschedules.map((reschedule) => reschedule.rescheduledDate),
        ...additions.map((addition) => addition.date),
      ];
      for (const dateKey of activeExceptionDates) {
        if (
          (!latestActiveDate || dateKey > latestActiveDate) &&
          isVehicleScheduledOnDate(
            vehicleSchedule,
            dateKey,
            reschedules,
            undefined,
            cancellations,
            additions,
          )
        ) {
          latestActiveDate = dateKey;
        }
      }
      const scanDate = new Date(`${horizon.through_date}T00:00:00.000Z`);
      const firstScheduleDate = new Date(
        `${vehicle.start_date}T00:00:00.000Z`,
      );
      while (
        Number.isFinite(scanDate.getTime()) &&
        Number.isFinite(firstScheduleDate.getTime()) &&
        scanDate >= firstScheduleDate
      ) {
        const dateKey = scanDate.toISOString().slice(0, 10);
        if (
          isVehicleScheduledOnDate(
            vehicleSchedule,
            dateKey,
            reschedules,
            undefined,
            cancellations,
            additions,
          )
        ) {
          if (!latestActiveDate || dateKey > latestActiveDate) {
            latestActiveDate = dateKey;
          }
          break;
        }
        scanDate.setUTCDate(scanDate.getUTCDate() - 1);
      }
      const hasCanceledTail =
        latestActiveDate !== null &&
        cancellations.some(
          (cancellation) =>
            cancellation.scheduledDate > latestActiveDate &&
            cancellation.scheduledDate <= horizon.through_date,
        );
      const hasRescheduledTail =
        latestActiveDate !== null &&
        reschedules.some(
          (reschedule) =>
            reschedule.scheduledDate > latestActiveDate &&
            reschedule.scheduledDate <= horizon.through_date,
        );
      const extensionAnchor =
        latestActiveDate !== null &&
        (latestActiveDate > horizon.through_date ||
          hasCanceledTail ||
          hasRescheduledTail)
          ? latestActiveDate
          : horizon.through_date;
      const nextThroughDate = getNextManagementPeriodEndDate(
        vehicleSchedule,
        extensionAnchor,
      );
      if (!nextThroughDate) {
        throw new Error("다음 관리 주기 종료일을 계산할 수 없습니다.");
      }

      const updatedAt = new Date().toISOString();
      const statements = [
        database
          .prepare(
            "UPDATE vehicle_schedule_horizons SET through_date = ?, updated_at = ? WHERE vehicle_id = ? AND through_date = ?",
          )
          .bind(
            nextThroughDate,
            updatedAt,
            body.vehicleId,
            horizon.through_date,
          ),
      ];
      if (extensionAnchor < nextThroughDate) {
        statements.push(
          database
            .prepare(
              "DELETE FROM vehicle_wash_cancellations WHERE vehicle_id = ? AND scheduled_date > ? AND scheduled_date <= ? AND EXISTS (SELECT 1 FROM vehicle_schedule_horizons WHERE vehicle_id = ? AND through_date = ?)",
            )
            .bind(
              body.vehicleId,
              extensionAnchor,
              nextThroughDate,
              body.vehicleId,
              nextThroughDate,
            ),
        );
        if (hasRescheduledTail) {
          statements.push(
            database
              .prepare(
                "DELETE FROM vehicle_wash_reschedules WHERE vehicle_id = ? AND scheduled_date > ? AND scheduled_date <= ? AND rescheduled_date <= ? AND EXISTS (SELECT 1 FROM vehicle_schedule_horizons WHERE vehicle_id = ? AND through_date = ?)",
              )
              .bind(
                body.vehicleId,
                extensionAnchor,
                nextThroughDate,
                extensionAnchor,
                body.vehicleId,
                nextThroughDate,
              ),
          );
        }
      }
      const [updateResult] = await database.batch(statements);
      if (updateResult.meta.changes !== 1) {
        throw new ApiError(
          409,
          "일정 범위가 이미 변경되었습니다. 다시 불러와 주세요.",
        );
      }

      const [remainingCancellations, remainingReschedules] =
        await Promise.all([
          database
            .prepare(
              "SELECT vehicle_id, scheduled_date, canceled_at FROM vehicle_wash_cancellations WHERE vehicle_id = ?",
            )
            .bind(body.vehicleId)
            .all<VehicleWashCancellationRow>(),
          database
            .prepare(
              "SELECT vehicle_id, scheduled_date, rescheduled_date, updated_at FROM vehicle_wash_reschedules WHERE vehicle_id = ?",
            )
            .bind(body.vehicleId)
            .all<VehicleWashRescheduleRow>(),
        ]);
      return jsonResponse({
        horizon: {
          vehicleId: body.vehicleId,
          throughDate: nextThroughDate,
          updatedAt,
        } satisfies VehicleScheduleHorizon,
        vehicleWashCancellations: remainingCancellations.results.map(
          (row) => ({
            vehicleId: row.vehicle_id,
            scheduledDate: row.scheduled_date,
            canceledAt: row.canceled_at,
          }),
        ),
        vehicleWashReschedules: remainingReschedules.results.map((row) => ({
          vehicleId: row.vehicle_id,
          scheduledDate: row.scheduled_date,
          rescheduledDate: row.rescheduled_date,
          updatedAt: row.updated_at,
        })),
      });
    }

    if (
      path === "/api/vehicle-wash-schedule-cancellations" &&
      request.method === "POST"
    ) {
      const body = await readJson(request);
      if (
        !isRecord(body) ||
        typeof body.vehicleId !== "string" ||
        body.vehicleId.length === 0 ||
        body.vehicleId.length > 100 ||
        !isDateKey(body.scheduledDate) ||
        (body.restoreFromBackup !== undefined &&
          typeof body.restoreFromBackup !== "boolean")
      ) {
        throw new ApiError(400, "차량과 삭제할 세차 날짜를 확인해 주세요.");
      }
      const restoreFromBackup = body.restoreFromBackup === true;

      const existingCancellation = await database
        .prepare(
          "SELECT vehicle_id, scheduled_date, canceled_at FROM vehicle_wash_cancellations WHERE vehicle_id = ? AND scheduled_date = ?",
        )
        .bind(body.vehicleId, body.scheduledDate)
        .first<VehicleWashCancellationRow>();
      if (existingCancellation) {
        return jsonResponse({
          vehicleId: existingCancellation.vehicle_id,
          scheduledDate: existingCancellation.scheduled_date,
          canceledAt: existingCancellation.canceled_at,
        } satisfies VehicleWashCancellation);
      }

      const vehicleRow = await database
        .prepare(
          "SELECT id, plate, apartment_name, is_active, is_random_schedule, start_date, wash_frequency, weekdays_json, monthly_day FROM vehicles WHERE id = ?",
        )
        .bind(body.vehicleId)
        .first<{
          id: string;
          plate: string;
          apartment_name: string;
          is_active: number;
          is_random_schedule: number;
          start_date: string;
          wash_frequency: WashFrequency;
          weekdays_json: string;
          monthly_day: number | null;
        }>();
      if (!vehicleRow) {
        throw new ApiError(404, "차량을 찾을 수 없습니다.");
      }
      const scheduleHorizon = await database
        .prepare(
          "SELECT through_date FROM vehicle_schedule_horizons WHERE vehicle_id = ?",
        )
        .bind(body.vehicleId)
        .first<{ through_date: string }>();
      if (!scheduleHorizon && vehicleRow.is_random_schedule !== 1) {
        throw new ApiError(
          409,
          "차량 일정 범위를 불러오지 못했습니다. 다시 불러와 주세요.",
        );
      }
      const scheduleVehicle = {
        id: vehicleRow.id,
        isActive: vehicleRow.is_active === 1,
        startDate: vehicleRow.start_date,
        washFrequency: vehicleRow.wash_frequency,
        isRandomSchedule: vehicleRow.is_random_schedule === 1,
        weekdays: parseJsonArray(vehicleRow.weekdays_json, isString),
        monthlyDay: vehicleRow.monthly_day,
      };
      const rescheduleRows = await database
        .prepare(
          "SELECT vehicle_id, scheduled_date, rescheduled_date, updated_at FROM vehicle_wash_reschedules WHERE vehicle_id = ?",
        )
        .bind(body.vehicleId)
        .all<VehicleWashRescheduleRow>();
      const reschedules: VehicleWashReschedule[] =
        rescheduleRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          scheduledDate: row.scheduled_date,
          rescheduledDate: row.rescheduled_date,
          updatedAt: row.updated_at,
        }));
      const cancellationRows = await database
        .prepare(
          "SELECT vehicle_id, scheduled_date, canceled_at FROM vehicle_wash_cancellations WHERE vehicle_id = ?",
        )
        .bind(body.vehicleId)
        .all<VehicleWashCancellationRow>();
      const cancellations: VehicleWashCancellation[] =
        cancellationRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          scheduledDate: row.scheduled_date,
          canceledAt: row.canceled_at,
        }));
      const additionRows = await database
        .prepare(
          "SELECT vehicle_id, date, created_at FROM vehicle_wash_schedule_additions WHERE vehicle_id = ?",
        )
        .bind(body.vehicleId)
        .all<VehicleWashAdditionRow>();
      const additions: VehicleWashAddition[] = additionRows.results.map(
        (row) => ({
          vehicleId: row.vehicle_id,
          date: row.date,
          createdAt: row.created_at,
        }),
      );
      const currentDate =
        reschedules.find(
          (reschedule) => reschedule.scheduledDate === body.scheduledDate,
        )?.rescheduledDate ?? body.scheduledDate;
      const hasActiveSchedule = isVehicleScheduledOnDate(
        scheduleVehicle,
        currentDate,
        reschedules,
        undefined,
        cancellations,
        additions,
      );
      if (
        !scheduleVehicle.isActive ||
        (!restoreFromBackup && !hasActiveSchedule)
      ) {
        const formattedPlate = vehicleRow.plate.replace(
          /^(.*[가-힣])\s*(\d{4})$/u,
          "$1 $2",
        );
        const reason = !scheduleVehicle.isActive
          ? "차량이 비활성 상태입니다."
          : "현재 일정 날짜에 활성 세차 일정이 없습니다. 이미 취소되었거나 다른 일정으로 이동되었는지 확인해 주세요.";
        throw new ApiError(
          400,
          `일정을 삭제할 수 없습니다. 아파트: ${vehicleRow.apartment_name}, 차량번호: ${formattedPlate}, 원래 일정: ${body.scheduledDate}, 현재 일정: ${currentDate}. 사유: ${reason}`,
        );
      }

      const canceledAt = new Date().toISOString();
      await database.batch([
        database
          .prepare(
            "INSERT INTO vehicle_wash_cancellations (vehicle_id, scheduled_date, canceled_at) VALUES (?, ?, ?)",
          )
          .bind(body.vehicleId, body.scheduledDate, canceledAt),
        database
          .prepare(
            "DELETE FROM vehicle_wash_reschedules WHERE vehicle_id = ? AND scheduled_date = ?",
          )
          .bind(body.vehicleId, body.scheduledDate),
        database
          .prepare(
            "DELETE FROM vehicle_wash_schedule_additions WHERE vehicle_id = ? AND date = ?",
          )
          .bind(body.vehicleId, body.scheduledDate),
        database
          .prepare(
            "DELETE FROM vehicle_wash_records WHERE vehicle_id = ? AND date IN (?, ?)",
          )
          .bind(body.vehicleId, body.scheduledDate, currentDate),
        database
          .prepare(
            "DELETE FROM vehicle_wash_postponements WHERE vehicle_id = ? AND date IN (?, ?)",
          )
          .bind(body.vehicleId, body.scheduledDate, currentDate),
        database
          .prepare(
            "DELETE FROM vehicle_wash_memos WHERE vehicle_id = ? AND date IN (?, ?)",
          )
          .bind(body.vehicleId, body.scheduledDate, currentDate),
        database
          .prepare(
            "DELETE FROM vehicle_wash_service_overrides WHERE vehicle_id = ? AND date IN (?, ?)",
          )
          .bind(body.vehicleId, body.scheduledDate, currentDate),
      ]);
      return jsonResponse({
        vehicleId: body.vehicleId,
        scheduledDate: body.scheduledDate,
        canceledAt,
      } satisfies VehicleWashCancellation);
    }

    if (
      path === "/api/vehicle-wash-postponements/reschedule" &&
      request.method === "POST"
    ) {
      const body = await readJson(request);
      const status = isRecord(body) ? body.status : undefined;
      if (
        !isRecord(body) ||
        typeof body.vehicleId !== "string" ||
        body.vehicleId.length === 0 ||
        body.vehicleId.length > 100 ||
        !isDateKey(body.scheduledDate) ||
        !isDateKey(body.rescheduledDate) ||
        (status !== null &&
          status !== "postponed" &&
          status !== "postponed_completed") ||
        typeof body.memo !== "string" ||
        body.memo.length > 10001
      ) {
        throw new ApiError(400, "차량과 연기할 날짜를 확인해 주세요.");
      }

      const vehicleRow = await database
        .prepare(
          "SELECT id, is_active, is_random_schedule, start_date, wash_frequency, weekdays_json, monthly_day FROM vehicles WHERE id = ?",
        )
        .bind(body.vehicleId)
        .first<{
          id: string;
          is_active: number;
          is_random_schedule: number;
          start_date: string;
          wash_frequency: WashFrequency;
          weekdays_json: string;
          monthly_day: number | null;
        }>();
      if (!vehicleRow) {
        throw new ApiError(404, "차량을 찾을 수 없습니다.");
      }
      if (vehicleRow.is_active !== 1) {
        throw new ApiError(400, "세차 중단 차량의 일정은 연기할 수 없습니다.");
      }

      const scheduleHorizon = await database
        .prepare(
          "SELECT through_date FROM vehicle_schedule_horizons WHERE vehicle_id = ?",
        )
        .bind(body.vehicleId)
        .first<{ through_date: string }>();
      if (!scheduleHorizon && vehicleRow.is_random_schedule !== 1) {
        throw new ApiError(
          409,
          "차량 일정 범위를 불러오지 못했습니다. 다시 불러와 주세요.",
        );
      }

      const scheduleVehicle = {
        id: vehicleRow.id,
        isActive: true,
        startDate: vehicleRow.start_date,
        washFrequency: vehicleRow.wash_frequency,
        isRandomSchedule: vehicleRow.is_random_schedule === 1,
        weekdays: parseJsonArray(vehicleRow.weekdays_json, isString),
        monthlyDay: vehicleRow.monthly_day,
      };
      const [
        rescheduleRows,
        cancellationRows,
        additionRows,
        recordRows,
        postponementRows,
        memoRows,
        serviceOverrideRows,
      ] = await Promise.all([
        database
          .prepare(
            "SELECT vehicle_id, scheduled_date, rescheduled_date, updated_at FROM vehicle_wash_reschedules WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashRescheduleRow>(),
        database
          .prepare(
            "SELECT vehicle_id, scheduled_date, canceled_at FROM vehicle_wash_cancellations WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashCancellationRow>(),
        database
          .prepare(
            "SELECT vehicle_id, date, created_at FROM vehicle_wash_schedule_additions WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashAdditionRow>(),
        database
          .prepare(
            "SELECT vehicle_id, date, completed_at FROM vehicle_wash_records WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashRecordRow>(),
        database
          .prepare(
            "SELECT vehicle_id, date, status, updated_at FROM vehicle_wash_postponements WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehiclePostponementRow>(),
        database
          .prepare(
            "SELECT vehicle_id, date, memo, special_note, updated_at FROM vehicle_wash_memos WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashMemoRow>(),
        database
          .prepare(
            "SELECT vehicle_id, date, service, updated_at FROM vehicle_wash_service_overrides WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashServiceOverrideRow>(),
      ]);
      const reschedules: VehicleWashReschedule[] =
        rescheduleRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          scheduledDate: row.scheduled_date,
          rescheduledDate: row.rescheduled_date,
          updatedAt: row.updated_at,
        }));
      const cancellations: VehicleWashCancellation[] =
        cancellationRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          scheduledDate: row.scheduled_date,
          canceledAt: row.canceled_at,
        }));
      const additions: VehicleWashAddition[] = additionRows.results.map(
        (row) => ({
          vehicleId: row.vehicle_id,
          date: row.date,
          createdAt: row.created_at,
        }),
      );
      const existingReschedule = reschedules.find(
        (item) => item.scheduledDate === body.scheduledDate,
      );
      const currentDate =
        existingReschedule?.rescheduledDate ?? body.scheduledDate;
      const currentIsAddition = additions.some(
        (addition) => addition.date === body.scheduledDate,
      );
      if (
        (scheduleVehicle.isRandomSchedule && !currentIsAddition) ||
        !isVehicleScheduledOnDate(
          scheduleVehicle,
          currentDate,
          reschedules,
          undefined,
          cancellations,
          additions,
        )
      ) {
        throw new ApiError(400, "연기할 예정 일정을 찾을 수 없습니다.");
      }
      if (body.rescheduledDate < currentDate) {
        throw new ApiError(400, "연기할 날짜는 현재 일정일 이후로 선택해 주세요.");
      }
      if (
        additions.some(
          (addition) =>
            addition.date === body.rescheduledDate &&
            addition.date !== body.scheduledDate,
        )
      ) {
        throw new ApiError(409, "직접 추가한 일정과 날짜가 겹칩니다.");
      }

      const isRecurringRoot = (date: string) =>
        !additions.some((addition) => addition.date === date) &&
        isVehicleScheduledOnDate(
          scheduleVehicle,
          date,
          [],
          undefined,
          cancellations,
        );
      const futureRootDates = new Set<string>();
      if (!scheduleVehicle.isRandomSchedule && !currentIsAddition) {
        for (const reschedule of reschedules) {
          if (
            reschedule.scheduledDate !== body.scheduledDate &&
            reschedule.rescheduledDate > currentDate &&
            isRecurringRoot(reschedule.scheduledDate)
          ) {
            futureRootDates.add(reschedule.scheduledDate);
          }
        }
        const futureRootsThroughDate = scheduleHorizon?.through_date;
        for (
          let date = addUtcDays(body.scheduledDate, 1);
          futureRootsThroughDate && date <= futureRootsThroughDate;
          date = addUtcDays(date, 1)
        ) {
          if (isRecurringRoot(date)) futureRootDates.add(date);
        }
      }
      const futureOccurrences = [...futureRootDates]
        .map((scheduledDate) => ({
          scheduledDate,
          rescheduledDate:
            reschedules.find(
              (item) => item.scheduledDate === scheduledDate,
            )?.rescheduledDate ?? scheduledDate,
        }))
        .filter((item) => item.rescheduledDate >= currentDate)
        .sort((left, right) =>
          left.rescheduledDate.localeCompare(right.rescheduledDate),
        );
      const nextScheduledDate = [
        ...futureOccurrences.map((item) => item.rescheduledDate),
        ...additions
          .filter(
            (addition) =>
              addition.date !== body.scheduledDate &&
              addition.date > currentDate,
          )
          .map((addition) => addition.date),
      ].sort()[0];
      const nextGapDays = nextScheduledDate
        ? daysBetweenDates(nextScheduledDate, body.rescheduledDate)
        : null;
      const isBiweekly = scheduleVehicle.washFrequency === "biweekly";
      const rescheduledDateConflictsWithFutureOccurrence =
        futureOccurrences.some(
          (item) => item.rescheduledDate === body.rescheduledDate,
        );
      const shouldCascade =
        body.rescheduledDate > currentDate &&
        futureOccurrences.length > 0 &&
        (rescheduledDateConflictsWithFutureOccurrence ||
          (isBiweekly
            ? nextGapDays !== null &&
              (nextGapDays <= 0 || (nextGapDays >= 6 && nextGapDays <= 8))
            : nextGapDays === null || nextGapDays < 2));

      const moves: {
        scheduledDate: string;
        previousDate: string;
        rescheduledDate: string;
        isCurrent: boolean;
      }[] = [
        {
          scheduledDate: body.scheduledDate,
          previousDate: currentDate,
          rescheduledDate: body.rescheduledDate,
          isCurrent: true,
        },
      ];
      if (shouldCascade) {
        const movingRoots = new Set([
          body.scheduledDate,
          ...futureOccurrences.map((item) => item.scheduledDate),
        ]);
        const sourceDates = new Set<string>();
        for (const move of moves) {
          sourceDates.add(move.scheduledDate);
          sourceDates.add(move.previousDate);
        }
        for (const item of futureOccurrences) {
          sourceDates.add(item.scheduledDate);
          sourceDates.add(item.rescheduledDate);
        }
        const excludedDates = new Set<string>([
          ...additions.map((item) => item.date),
          ...cancellations.map((item) => item.scheduledDate),
          body.rescheduledDate,
        ]);
        for (const reschedule of reschedules) {
          if (!movingRoots.has(reschedule.scheduledDate)) {
            excludedDates.add(reschedule.rescheduledDate);
          }
        }
        for (const row of [
          ...recordRows.results,
          ...postponementRows.results,
          ...memoRows.results,
          ...serviceOverrideRows.results,
        ]) {
          if (!sourceDates.has(row.date)) excludedDates.add(row.date);
        }
        const followingDates =
          isBiweekly &&
          nextGapDays !== null &&
          nextGapDays >= 6 &&
          nextGapDays <= 8
            ? futureOccurrences.map((item) =>
                addUtcDays(item.rescheduledDate, 7),
              )
            : getFollowingVehicleWashScheduleDates(
                scheduleVehicle,
                body.rescheduledDate,
                futureOccurrences.length,
                excludedDates,
              );
        if (followingDates.length !== futureOccurrences.length) {
          throw new ApiError(
            409,
            "기존 세차 규칙에 맞는 후속 일정을 계산하지 못했습니다.",
          );
        }
        futureOccurrences.forEach((item, index) => {
          moves.push({
            scheduledDate: item.scheduledDate,
            previousDate: item.rescheduledDate,
            rescheduledDate: followingDates[index],
            isCurrent: false,
          });
        });
      }

      const shadowedRecurringDates = new Set(
        moves
          .filter((move) => move.previousDate !== move.scheduledDate)
          .map((move) => move.previousDate)
          .filter(
            (date) =>
              isRecurringRoot(date) &&
              !reschedules.some((item) => item.scheduledDate === date),
          ),
      );
      const allSourceDates = new Set<string>(
        moves.flatMap((move) => [move.scheduledDate, move.previousDate]),
      );
      const destinationDates = new Set<string>();
      for (const move of moves) {
        if (destinationDates.has(move.rescheduledDate)) {
          throw new ApiError(409, "후속 세차 일정 날짜가 서로 겹칩니다.");
        }
        destinationDates.add(move.rescheduledDate);
        if (
          (recordRows.results.some(
            (row) =>
              row.date === move.rescheduledDate &&
              !allSourceDates.has(row.date),
          ) ||
            postponementRows.results.some(
              (row) =>
                row.date === move.rescheduledDate &&
                !allSourceDates.has(row.date),
            )) &&
          move.rescheduledDate !== currentDate
        ) {
          throw new ApiError(409, "변경할 날짜에 다른 세차 기록이 있습니다.");
        }
        if (
          memoRows.results.some(
            (row) =>
              row.date === move.rescheduledDate &&
              !allSourceDates.has(row.date),
          )
        ) {
          throw new ApiError(
            409,
            "변경할 날짜에 이미 특이 사항이 있습니다. 내용을 정리한 뒤 다시 변경해 주세요.",
          );
        }
        if (
          serviceOverrideRows.results.some(
            (row) =>
              row.date === move.rescheduledDate &&
              !allSourceDates.has(row.date),
          )
        ) {
          throw new ApiError(
            409,
            "변경할 날짜에 이미 세차 종류가 지정되어 있습니다.",
          );
        }
      }

      const updatedAt = new Date().toISOString();
      const movingRescheduleRoots = new Set(
        moves.map((move) => move.scheduledDate),
      );
      const statements = [
        ...[...shadowedRecurringDates].map((date) =>
          database
            .prepare(
              "INSERT INTO vehicle_wash_cancellations (vehicle_id, scheduled_date, canceled_at) VALUES (?, ?, ?) ON CONFLICT(vehicle_id, scheduled_date) DO NOTHING",
            )
            .bind(body.vehicleId, date, updatedAt),
        ),
        ...[...movingRescheduleRoots].map((date) =>
          database
            .prepare(
              "DELETE FROM vehicle_wash_reschedules WHERE vehicle_id = ? AND scheduled_date = ?",
            )
            .bind(body.vehicleId, date),
        ),
        ...[...allSourceDates].flatMap((date) => [
          database
            .prepare(
              "DELETE FROM vehicle_wash_records WHERE vehicle_id = ? AND date = ?",
            )
            .bind(body.vehicleId, date),
          database
            .prepare(
              "DELETE FROM vehicle_wash_postponements WHERE vehicle_id = ? AND date = ?",
            )
            .bind(body.vehicleId, date),
          database
            .prepare(
              "DELETE FROM vehicle_wash_memos WHERE vehicle_id = ? AND date = ?",
            )
            .bind(body.vehicleId, date),
          database
            .prepare(
              "DELETE FROM vehicle_wash_service_overrides WHERE vehicle_id = ? AND date = ?",
            )
            .bind(body.vehicleId, date),
        ]),
      ];
      for (const move of moves) {
        if (move.scheduledDate !== move.rescheduledDate) {
          statements.push(
            database
              .prepare(
                "INSERT INTO vehicle_wash_reschedules (vehicle_id, scheduled_date, rescheduled_date, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(vehicle_id, scheduled_date) DO UPDATE SET rescheduled_date = excluded.rescheduled_date, updated_at = excluded.updated_at",
              )
              .bind(
                body.vehicleId,
                move.scheduledDate,
                move.rescheduledDate,
                updatedAt,
              ),
          );
        }
        const sourceDates = new Set([move.scheduledDate, move.previousDate]);
        if (!move.isCurrent || status === null) {
          const completedRecord = recordRows.results.find((row) =>
            sourceDates.has(row.date),
          );
          if (completedRecord) {
            statements.push(
              database
                .prepare(
                  "INSERT INTO vehicle_wash_records (vehicle_id, date, completed_at) VALUES (?, ?, ?) ON CONFLICT(vehicle_id, date) DO UPDATE SET completed_at = excluded.completed_at",
                )
                .bind(
                  body.vehicleId,
                  move.rescheduledDate,
                  completedRecord.completed_at,
                ),
            );
          }
          const previousPostponement = postponementRows.results.find((row) =>
            sourceDates.has(row.date),
          );
          if (previousPostponement) {
            statements.push(
              database
                .prepare(
                  "INSERT INTO vehicle_wash_postponements (vehicle_id, date, status, memo, updated_at) VALUES (?, ?, ?, '', ?) ON CONFLICT(vehicle_id, date) DO UPDATE SET status = excluded.status, memo = '', updated_at = excluded.updated_at",
                )
                .bind(
                  body.vehicleId,
                  move.rescheduledDate,
                  previousPostponement.status,
                  updatedAt,
                ),
            );
          }
        }
        const sourceMemos = memoRows.results.filter(
          (row) =>
            sourceDates.has(row.date) &&
            (row.memo.trim().length > 0 ||
              row.special_note.trim().length > 0),
        );
        const memoText = move.isCurrent
          ? body.memo.trim()
          : [
              ...new Set(
                sourceMemos
                  .flatMap((row) => [
                    row.memo.trim(),
                    row.special_note.trim(),
                  ])
                  .filter(Boolean),
              ),
            ].join("\n");
        if (memoText) {
          statements.push(
            database
              .prepare(
                "INSERT INTO vehicle_wash_memos (vehicle_id, date, memo, special_note, updated_at) VALUES (?, ?, '', ?, ?) ON CONFLICT(vehicle_id, date) DO UPDATE SET memo = '', special_note = excluded.special_note, updated_at = excluded.updated_at",
              )
              .bind(body.vehicleId, move.rescheduledDate, memoText, updatedAt),
          );
        }
        const serviceOverride =
          serviceOverrideRows.results.find(
            (row) => row.date === move.previousDate,
          ) ??
          serviceOverrideRows.results.find(
            (row) => row.date === move.scheduledDate,
          );
        if (serviceOverride) {
          statements.push(
            database
              .prepare(
                "INSERT INTO vehicle_wash_service_overrides (vehicle_id, date, service, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(vehicle_id, date) DO UPDATE SET service = excluded.service, updated_at = excluded.updated_at",
              )
              .bind(
                body.vehicleId,
                move.rescheduledDate,
                serviceOverride.service,
                updatedAt,
              ),
          );
        }
      }
      if (status !== null) {
        statements.push(
          database
            .prepare(
              "INSERT INTO vehicle_wash_postponements (vehicle_id, date, status, memo, updated_at) VALUES (?, ?, ?, '', ?) ON CONFLICT(vehicle_id, date) DO UPDATE SET status = excluded.status, memo = '', updated_at = excluded.updated_at",
            )
            .bind(body.vehicleId, body.rescheduledDate, status, updatedAt),
        );
      }
      await database.batch(statements);

      const [
        updatedRecordRows,
        updatedPostponementRows,
        updatedMemoRows,
        updatedRescheduleRows,
        updatedCancellationRows,
        updatedServiceOverrideRows,
      ] = await Promise.all([
        database
          .prepare(
            "SELECT vehicle_id, date, completed_at FROM vehicle_wash_records WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashRecordRow>(),
        database
          .prepare(
            "SELECT vehicle_id, date, status, updated_at FROM vehicle_wash_postponements WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehiclePostponementRow>(),
        database
          .prepare(
            "SELECT vehicle_id, date, memo, special_note, updated_at FROM vehicle_wash_memos WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashMemoRow>(),
        database
          .prepare(
            "SELECT vehicle_id, scheduled_date, rescheduled_date, updated_at FROM vehicle_wash_reschedules WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashRescheduleRow>(),
        database
          .prepare(
            "SELECT vehicle_id, scheduled_date, canceled_at FROM vehicle_wash_cancellations WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashCancellationRow>(),
        database
          .prepare(
            "SELECT vehicle_id, date, service, updated_at FROM vehicle_wash_service_overrides WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashServiceOverrideRow>(),
      ]);
      const result: VehicleWashPostponementResult = {
        vehicleWashRecords: updatedRecordRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          date: row.date,
          completedAt: row.completed_at,
        })),
        vehiclePostponements: updatedPostponementRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          date: row.date,
          status: row.status,
          updatedAt: row.updated_at,
        })),
        vehicleWashMemos: updatedMemoRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          date: row.date,
          memo: row.memo,
          specialNote: row.special_note,
          updatedAt: row.updated_at,
        })),
        vehicleWashReschedules: updatedRescheduleRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          scheduledDate: row.scheduled_date,
          rescheduledDate: row.rescheduled_date,
          updatedAt: row.updated_at,
        })),
        vehicleWashCancellations: updatedCancellationRows.results.map(
          (row) => ({
            vehicleId: row.vehicle_id,
            scheduledDate: row.scheduled_date,
            canceledAt: row.canceled_at,
          }),
        ),
        vehicleWashServiceOverrides: updatedServiceOverrideRows.results.map(
          (row) => ({
            vehicleId: row.vehicle_id,
            date: row.date,
            service: row.service,
            updatedAt: row.updated_at,
          }),
        ),
      };
      return jsonResponse(result);
    }

    if (
      path === "/api/vehicle-wash-reschedules" &&
      request.method === "PUT"
    ) {
      const body = await readJson(request);
      if (
        !isRecord(body) ||
        typeof body.vehicleId !== "string" ||
        body.vehicleId.length === 0 ||
        body.vehicleId.length > 100 ||
        !isDateKey(body.scheduledDate) ||
        !isDateKey(body.rescheduledDate) ||
        (body.cascadeFuture !== undefined &&
          typeof body.cascadeFuture !== "boolean")
      ) {
        throw new ApiError(400, "차량과 변경할 세차 날짜를 확인해 주세요.");
      }

      const vehicleRow = await database
        .prepare(
          "SELECT id, plate, apartment_name, is_active, is_random_schedule, start_date, wash_frequency, weekdays_json, monthly_day FROM vehicles WHERE id = ?",
        )
        .bind(body.vehicleId)
        .first<{
          id: string;
          plate: string;
          apartment_name: string;
          is_active: number;
          is_random_schedule: number;
          start_date: string;
          wash_frequency: WashFrequency;
          weekdays_json: string;
          monthly_day: number | null;
        }>();
      if (!vehicleRow) {
        throw new ApiError(404, "차량을 찾을 수 없습니다.");
      }
      const scheduleHorizon = await database
        .prepare(
          "SELECT through_date FROM vehicle_schedule_horizons WHERE vehicle_id = ?",
        )
        .bind(body.vehicleId)
        .first<{ through_date: string }>();
      if (!scheduleHorizon && vehicleRow.is_random_schedule !== 1) {
        throw new ApiError(
          409,
          "차량 일정 범위를 불러오지 못했습니다. 다시 불러와 주세요.",
        );
      }
      const additionRoot = await database
        .prepare(
          "SELECT date FROM vehicle_wash_schedule_additions WHERE vehicle_id = ? AND date = ?",
        )
        .bind(body.vehicleId, body.scheduledDate)
        .first<{ date: string }>();
      if (vehicleRow.is_random_schedule === 1 && !additionRoot) {
        throw new ApiError(400, "변경할 랜덤 세차 일정을 찾을 수 없습니다.");
      }

      const scheduleVehicle = {
        id: vehicleRow.id,
        isActive: vehicleRow.is_active === 1,
        startDate: vehicleRow.start_date,
        washFrequency: vehicleRow.wash_frequency,
        isRandomSchedule: vehicleRow.is_random_schedule === 1,
        weekdays: parseJsonArray(vehicleRow.weekdays_json, isString),
        monthlyDay: vehicleRow.monthly_day,
      };
      const rescheduleRows = await database
        .prepare(
          "SELECT vehicle_id, scheduled_date, rescheduled_date, updated_at FROM vehicle_wash_reschedules WHERE vehicle_id = ?",
        )
        .bind(body.vehicleId)
        .all<VehicleWashRescheduleRow>();
      const reschedules: VehicleWashReschedule[] =
        rescheduleRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          scheduledDate: row.scheduled_date,
          rescheduledDate: row.rescheduled_date,
          updatedAt: row.updated_at,
        }));
      const cancellationRows = await database
        .prepare(
          "SELECT vehicle_id, scheduled_date, canceled_at FROM vehicle_wash_cancellations WHERE vehicle_id = ?",
        )
        .bind(body.vehicleId)
        .all<VehicleWashCancellationRow>();
      const cancellations: VehicleWashCancellation[] =
        cancellationRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          scheduledDate: row.scheduled_date,
          canceledAt: row.canceled_at,
        }));
      const additionRows = await database
        .prepare(
          "SELECT vehicle_id, date, created_at FROM vehicle_wash_schedule_additions WHERE vehicle_id = ?",
        )
        .bind(body.vehicleId)
        .all<VehicleWashAdditionRow>();
      const additions: VehicleWashAddition[] = additionRows.results.map(
        (row) => ({
          vehicleId: row.vehicle_id,
          date: row.date,
          createdAt: row.created_at,
        }),
      );
      const existingReschedule = reschedules.find(
        (reschedule) => reschedule.scheduledDate === body.scheduledDate,
      );
      const isSourceDateCanceled = cancellations.some(
        (cancellation) =>
          cancellation.scheduledDate === body.scheduledDate,
      );
      const isSourceDateRestorable =
        existingReschedule !== undefined ||
        isSourceDateCanceled ||
        isVehicleScheduledOnDate(
          scheduleVehicle,
          body.scheduledDate,
          [],
          undefined,
          cancellations,
          additions,
        );
      const formattedPlate = vehicleRow.plate.replace(
        /^(.*[가-힣])\s*(\d{4})$/u,
        "$1 $2",
      );
      if (
        !scheduleVehicle.isActive ||
        !isSourceDateRestorable
      ) {
        const reason = !scheduleVehicle.isActive
          ? "차량이 비활성 상태입니다."
          : `원래 날짜가 현재 주기 또는 관리 범위 내 예정 일정에 없습니다. 관리 범위 종료일: ${scheduleHorizon?.through_date ?? "미설정"}.`;
        throw new ApiError(
          400,
          `일정을 변경할 수 없습니다. 아파트: ${vehicleRow.apartment_name}, 차량번호: ${formattedPlate}, 원래 일정: ${body.scheduledDate}, 요청 변경: ${body.scheduledDate} → ${body.rescheduledDate}. 사유: ${reason}`,
        );
      }

      const previousDate =
        existingReschedule?.rescheduledDate ?? body.scheduledDate;
      const moves: {
        scheduledDate: string;
        previousDate: string;
        rescheduledDate: string;
      }[] = [
        {
          scheduledDate: body.scheduledDate,
          previousDate,
          rescheduledDate: body.rescheduledDate,
        },
      ];
      const shouldCascadeEarlierSchedule =
        body.cascadeFuture === true &&
        !scheduleVehicle.isRandomSchedule &&
        !additions.some((addition) => addition.date === body.scheduledDate) &&
        body.rescheduledDate < previousDate;
      const shouldUpdateVehicleStartDate =
        shouldCascadeEarlierSchedule &&
        body.scheduledDate === vehicleRow.start_date;
      if (shouldCascadeEarlierSchedule) {
        const isRecurringRoot = (date: string) =>
          !additions.some((addition) => addition.date === date) &&
          isVehicleScheduledOnDate(
            scheduleVehicle,
            date,
            [],
            undefined,
            cancellations,
          );
        const futureRootDates = new Set<string>();
        for (const reschedule of reschedules) {
          if (
            reschedule.scheduledDate !== body.scheduledDate &&
            reschedule.rescheduledDate > previousDate &&
            isRecurringRoot(reschedule.scheduledDate)
          ) {
            futureRootDates.add(reschedule.scheduledDate);
          }
        }
        for (
          let date = addUtcDays(body.scheduledDate, 1);
          scheduleHorizon &&
          date <= scheduleHorizon.through_date;
          date = addUtcDays(date, 1)
        ) {
          if (isRecurringRoot(date)) futureRootDates.add(date);
        }
        const futureOccurrences = [...futureRootDates]
          .map((scheduledDate) => ({
            scheduledDate,
            rescheduledDate:
              reschedules.find(
                (reschedule) => reschedule.scheduledDate === scheduledDate,
              )?.rescheduledDate ?? scheduledDate,
          }))
          .filter((occurrence) => occurrence.rescheduledDate > previousDate)
          .sort((left, right) =>
            left.rescheduledDate.localeCompare(right.rescheduledDate),
          );
        const movingRoots = new Set([
          body.scheduledDate,
          ...futureOccurrences.map((occurrence) => occurrence.scheduledDate),
        ]);
        const shiftDays = daysBetweenDates(
          body.rescheduledDate,
          previousDate,
        );
        const followingDates =
          body.rescheduledDate === body.scheduledDate
            ? getFollowingVehicleWashScheduleDates(
                scheduleVehicle,
                body.rescheduledDate,
                futureOccurrences.length,
                new Set([
                  ...additions.map((addition) => addition.date),
                  ...cancellations.map(
                    (cancellation) => cancellation.scheduledDate,
                  ),
                  ...reschedules
                    .filter(
                      (reschedule) =>
                        !movingRoots.has(reschedule.scheduledDate),
                    )
                    .map((reschedule) => reschedule.rescheduledDate),
                  body.rescheduledDate,
                ]),
              )
            : futureOccurrences.map((occurrence) =>
                addUtcDays(occurrence.rescheduledDate, shiftDays),
              );
        if (followingDates.length !== futureOccurrences.length) {
          throw new ApiError(
            409,
            "기존 세차 규칙에 맞는 후속 일정을 계산하지 못했습니다.",
          );
        }
        futureOccurrences.forEach((occurrence, index) => {
          moves.push({
            scheduledDate: occurrence.scheduledDate,
            previousDate: occurrence.rescheduledDate,
            rescheduledDate: followingDates[index],
          });
        });
      }

      const movingRoots = new Set(
        moves.map((move) => move.scheduledDate),
      );
      const allSourceDates = new Set(
        moves.flatMap((move) => [move.scheduledDate, move.previousDate]),
      );
      const targetDates = new Set<string>();
      const remainingReschedules = reschedules.filter(
        (reschedule) => !movingRoots.has(reschedule.scheduledDate),
      );
      const activeRemainingReschedules = remainingReschedules.filter(
        (reschedule) =>
          isVehicleScheduledOnDate(
            scheduleVehicle,
            reschedule.scheduledDate,
            [],
            undefined,
            cancellations,
            additions,
          ),
      );
      const activeRescheduleRoots = new Set(
        activeRemainingReschedules.map((reschedule) => reschedule.scheduledDate),
      );
      const validationCancellations = [
        ...cancellations,
        ...[...movingRoots]
          .filter(
            (scheduledDate) =>
              !cancellations.some(
                (cancellation) =>
                  cancellation.scheduledDate === scheduledDate,
              ),
          )
          .map((scheduledDate) => ({
            vehicleId: vehicleRow.id,
            scheduledDate,
            canceledAt: "",
          })),
      ];
      for (const move of moves) {
        if (targetDates.has(move.rescheduledDate)) {
          throw new ApiError(409, "후속 세차 일정 날짜가 서로 겹칩니다.");
        }
        targetDates.add(move.rescheduledDate);
        if (
          (activeRemainingReschedules.some(
            (reschedule) =>
              reschedule.rescheduledDate === move.rescheduledDate,
          ) ||
            (move.rescheduledDate !== move.previousDate &&
              isVehicleScheduledOnDate(
                scheduleVehicle,
                move.rescheduledDate,
                activeRemainingReschedules,
                undefined,
                validationCancellations,
                additions,
              )))
        ) {
          throw new ApiError(
            409,
            `아파트 ${vehicleRow.apartment_name}, 차량 ${formattedPlate}의 정기 일정 ${move.rescheduledDate}와 충돌합니다. 변경 요청: ${body.scheduledDate} → ${body.rescheduledDate}.`,
          );
        }
      }
      const inactiveRescheduleRootsToClear = new Set(
        remainingReschedules
          .filter(
            (reschedule) =>
              targetDates.has(reschedule.rescheduledDate) &&
              !activeRescheduleRoots.has(reschedule.scheduledDate),
          )
          .map((reschedule) => reschedule.scheduledDate),
      );

      const [recordRows, postponementRows, memoRows, serviceOverrideRows] =
        await Promise.all([
          database
            .prepare(
              "SELECT date, completed_at FROM vehicle_wash_records WHERE vehicle_id = ?",
            )
            .bind(body.vehicleId)
            .all<{ date: string; completed_at: string }>(),
          database
            .prepare(
              "SELECT date, status, updated_at FROM vehicle_wash_postponements WHERE vehicle_id = ?",
            )
            .bind(body.vehicleId)
            .all<{ date: string; status: string; updated_at: string }>(),
          database
            .prepare(
              "SELECT date, memo, special_note FROM vehicle_wash_memos WHERE vehicle_id = ?",
            )
            .bind(body.vehicleId)
            .all<{ date: string; memo: string; special_note: string }>(),
          database
            .prepare(
              "SELECT date, service FROM vehicle_wash_service_overrides WHERE vehicle_id = ?",
            )
            .bind(body.vehicleId)
            .all<{ date: string; service: VehicleWashServiceOverride["service"] }>(),
        ]);
      for (const move of moves) {
        if (
          recordRows.results.some(
            (row) =>
              row.date === move.rescheduledDate &&
              !allSourceDates.has(row.date),
          ) ||
          postponementRows.results.some(
            (row) =>
              row.date === move.rescheduledDate &&
              !allSourceDates.has(row.date),
          )
        ) {
          throw new ApiError(409, "해당 날짜에 이미 다른 세차 기록이 있습니다.");
        }
        const hasMemoConflict = memoRows.results.some(
          (row) =>
            row.date === move.rescheduledDate &&
            !allSourceDates.has(row.date),
        );
        const hasServiceOverrideConflict = serviceOverrideRows.results.some(
          (row) =>
            row.date === move.rescheduledDate &&
            !allSourceDates.has(row.date),
        );
        if (hasMemoConflict || hasServiceOverrideConflict) {
          throw new ApiError(
            409,
            "변경할 날짜에 이미 세차 정보가 있습니다. 기존 내용을 정리한 뒤 다시 변경해 주세요.",
          );
        }
      }

      const updatedAt = new Date().toISOString();
      const statements = [
        ...[...movingRoots].map((date) =>
          database
            .prepare(
              "DELETE FROM vehicle_wash_reschedules WHERE vehicle_id = ? AND scheduled_date = ?",
            )
            .bind(body.vehicleId, date),
        ),
        ...[...inactiveRescheduleRootsToClear].map((date) =>
          database
            .prepare(
              "DELETE FROM vehicle_wash_reschedules WHERE vehicle_id = ? AND scheduled_date = ?",
            )
            .bind(body.vehicleId, date),
        ),
        ...[...allSourceDates].flatMap((date) => [
          database
            .prepare(
              "DELETE FROM vehicle_wash_records WHERE vehicle_id = ? AND date = ?",
            )
            .bind(body.vehicleId, date),
          database
            .prepare(
              "DELETE FROM vehicle_wash_postponements WHERE vehicle_id = ? AND date = ?",
            )
            .bind(body.vehicleId, date),
          database
            .prepare(
              "DELETE FROM vehicle_wash_memos WHERE vehicle_id = ? AND date = ?",
            )
            .bind(body.vehicleId, date),
          database
            .prepare(
              "DELETE FROM vehicle_wash_service_overrides WHERE vehicle_id = ? AND date = ?",
            )
            .bind(body.vehicleId, date),
        ]),
      ];
      if (isSourceDateCanceled) {
        statements.push(
          database
            .prepare(
              "DELETE FROM vehicle_wash_cancellations WHERE vehicle_id = ? AND scheduled_date = ?",
            )
            .bind(body.vehicleId, body.scheduledDate),
        );
      }
      for (const move of moves) {
        if (move.rescheduledDate !== move.scheduledDate) {
          statements.push(
            database
              .prepare(
                "INSERT INTO vehicle_wash_reschedules (vehicle_id, scheduled_date, rescheduled_date, updated_at) VALUES (?, ?, ?, ?)",
              )
              .bind(
                body.vehicleId,
                move.scheduledDate,
                move.rescheduledDate,
                updatedAt,
              ),
          );
        }
        const moveSourceDates = new Set([
          move.scheduledDate,
          move.previousDate,
        ]);
        const completedRecord = recordRows.results.find((row) =>
          moveSourceDates.has(row.date),
        );
        if (completedRecord) {
          statements.push(
            database
              .prepare(
                "INSERT INTO vehicle_wash_records (vehicle_id, date, completed_at) VALUES (?, ?, ?)",
              )
              .bind(
                body.vehicleId,
                move.rescheduledDate,
                completedRecord.completed_at,
              ),
          );
        }
        const completedPostponement = postponementRows.results.find(
          (row) =>
            moveSourceDates.has(row.date) &&
            row.status === "postponed_completed",
        );
        if (completedPostponement) {
          statements.push(
            database
              .prepare(
                "INSERT INTO vehicle_wash_postponements (vehicle_id, date, status, memo, updated_at) VALUES (?, ?, 'postponed_completed', '', ?)",
              )
              .bind(body.vehicleId, move.rescheduledDate, updatedAt),
          );
        }
        const sourceMemos = memoRows.results.filter(
          (memo) =>
            moveSourceDates.has(memo.date) &&
            (memo.memo.trim().length > 0 ||
              memo.special_note.trim().length > 0),
        );
        const memoText = [
          ...new Set(
            sourceMemos
              .flatMap((memo) => [
                memo.memo.trim(),
                memo.special_note.trim(),
              ])
              .filter(Boolean),
          ),
        ]
          .join("\n")
          .trim();
        if (memoText) {
          if (memoText.length > 10001) {
            throw new ApiError(
              409,
              "기존 날짜의 특이 사항을 변경할 날짜로 옮길 수 없습니다. 내용을 정리한 뒤 다시 변경해 주세요.",
            );
          }
          statements.push(
            database
              .prepare(
                "INSERT INTO vehicle_wash_memos (vehicle_id, date, memo, special_note, updated_at) VALUES (?, ?, '', ?, ?)",
              )
              .bind(body.vehicleId, move.rescheduledDate, memoText, updatedAt),
          );
        }
        const serviceOverride =
          serviceOverrideRows.results.find(
            (override) => override.date === move.previousDate,
          ) ??
          serviceOverrideRows.results.find(
            (override) => override.date === move.scheduledDate,
          );
        if (serviceOverride) {
          statements.push(
            database
              .prepare(
                "INSERT INTO vehicle_wash_service_overrides (vehicle_id, date, service, updated_at) VALUES (?, ?, ?, ?)",
              )
              .bind(
                body.vehicleId,
                move.rescheduledDate,
                serviceOverride.service,
                updatedAt,
              ),
          );
        }
      }
      const vehicleStartDate = shouldUpdateVehicleStartDate
        ? body.rescheduledDate
        : vehicleRow.start_date;
      if (shouldUpdateVehicleStartDate) {
        statements.push(
          database
            .prepare("UPDATE vehicles SET start_date = ? WHERE id = ?")
            .bind(vehicleStartDate, body.vehicleId),
        );
      }
      await database.batch(statements);

      const [
        updatedRecordRows,
        updatedPostponementRows,
        updatedMemoRows,
        updatedRescheduleRows,
        updatedCancellationRows,
        updatedServiceOverrideRows,
      ] = await Promise.all([
        database
          .prepare(
            "SELECT vehicle_id, date, completed_at FROM vehicle_wash_records WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashRecordRow>(),
        database
          .prepare(
            "SELECT vehicle_id, date, status, updated_at FROM vehicle_wash_postponements WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehiclePostponementRow>(),
        database
          .prepare(
            "SELECT vehicle_id, date, memo, special_note, updated_at FROM vehicle_wash_memos WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashMemoRow>(),
        database
          .prepare(
            "SELECT vehicle_id, scheduled_date, rescheduled_date, updated_at FROM vehicle_wash_reschedules WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashRescheduleRow>(),
        database
          .prepare(
            "SELECT vehicle_id, scheduled_date, canceled_at FROM vehicle_wash_cancellations WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashCancellationRow>(),
        database
          .prepare(
            "SELECT vehicle_id, date, service, updated_at FROM vehicle_wash_service_overrides WHERE vehicle_id = ?",
          )
          .bind(body.vehicleId)
          .all<VehicleWashServiceOverrideRow>(),
      ]);
      const result: VehicleWashRescheduleResult = {
        vehicleStartDate,
        reschedule: {
          vehicleId: body.vehicleId,
          scheduledDate: body.scheduledDate,
          rescheduledDate: body.rescheduledDate,
          updatedAt,
        },
        vehicleWashRecords: updatedRecordRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          date: row.date,
          completedAt: row.completed_at,
        })),
        vehiclePostponements: updatedPostponementRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          date: row.date,
          status: row.status,
          updatedAt: row.updated_at,
        })),
        vehicleWashMemos: updatedMemoRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          date: row.date,
          memo: row.memo,
          specialNote: row.special_note,
          updatedAt: row.updated_at,
        })),
        vehicleWashReschedules: updatedRescheduleRows.results.map((row) => ({
          vehicleId: row.vehicle_id,
          scheduledDate: row.scheduled_date,
          rescheduledDate: row.rescheduled_date,
          updatedAt: row.updated_at,
        })),
        vehicleWashCancellations: updatedCancellationRows.results.map(
          (row) => ({
            vehicleId: row.vehicle_id,
            scheduledDate: row.scheduled_date,
            canceledAt: row.canceled_at,
          }),
        ),
        vehicleWashServiceOverrides: updatedServiceOverrideRows.results.map(
          (row) => ({
            vehicleId: row.vehicle_id,
            date: row.date,
            service: row.service,
            updatedAt: row.updated_at,
          }),
        ),
      };
      return jsonResponse(result);
    }

    if (path === "/api/vehicle-washes" && request.method === "PUT") {
      const body = await readJson(request);
      if (
        !isRecord(body) ||
        typeof body.vehicleId !== "string" ||
        body.vehicleId.length === 0 ||
        body.vehicleId.length > 100 ||
        !isDateKey(body.date)
      ) {
        throw new ApiError(400, "차량과 세차 날짜를 확인해 주세요.");
      }
      const vehicle = await database
        .prepare("SELECT id FROM vehicles WHERE id = ?")
        .bind(body.vehicleId)
        .first<{ id: string }>();
      if (!vehicle) {
        throw new ApiError(404, "차량을 찾을 수 없습니다.");
      }
      const completedAt = new Date().toISOString();
      await database.batch([
        database
          .prepare(
            "INSERT INTO vehicle_wash_records (vehicle_id, date, completed_at) VALUES (?, ?, ?) ON CONFLICT(vehicle_id, date) DO UPDATE SET completed_at = excluded.completed_at",
          )
          .bind(body.vehicleId, body.date, completedAt),
        database
          .prepare(
            "DELETE FROM vehicle_wash_postponements WHERE vehicle_id = ? AND date = ?",
          )
          .bind(body.vehicleId, body.date),
      ]);
      const saved = await database
        .prepare(
          "SELECT vehicle_id, date, completed_at FROM vehicle_wash_records WHERE vehicle_id = ? AND date = ?",
        )
        .bind(body.vehicleId, body.date)
        .first<VehicleWashRecordRow>();
      if (!saved) {
        throw new Error("세차 완료 기록을 다시 읽지 못했습니다.");
      }
      const record: VehicleWashRecord = {
        vehicleId: saved.vehicle_id,
        date: saved.date,
        completedAt: saved.completed_at,
      };
      return jsonResponse(record);
    }

    if (path === "/api/vehicle-washes" && request.method === "DELETE") {
      const vehicleId = url.searchParams.get("vehicleId");
      const date = url.searchParams.get("date");
      if (
        !vehicleId ||
        vehicleId.length > 100 ||
        !isDateKey(date)
      ) {
        throw new ApiError(400, "차량과 세차 날짜를 확인해 주세요.");
      }
      await database.batch([
        database
          .prepare(
            "DELETE FROM vehicle_wash_records WHERE vehicle_id = ? AND date = ?",
          )
          .bind(vehicleId, date),
        database
          .prepare(
            "DELETE FROM vehicle_wash_postponements WHERE vehicle_id = ? AND date = ?",
          )
          .bind(vehicleId, date),
      ]);
      return jsonResponse({ ok: true });
    }

    if (path === "/api/payments" && request.method === "PUT") {
      const payment = parsePayrollPayment(await readJson(request));
      await database
        .prepare(
          "INSERT INTO payroll_payments (employee_id, month, paid_at) VALUES (?, ?, ?) ON CONFLICT(employee_id, month) DO UPDATE SET paid_at = excluded.paid_at",
        )
        .bind(payment.employeeId, payment.month, payment.paidAt)
        .run();
      return jsonResponse({ ok: true });
    }

    if (path === "/api/payments" && request.method === "DELETE") {
      const employeeId = url.searchParams.get("employeeId");
      const month = url.searchParams.get("month");
      if (!employeeId || !isMonthKey(month)) {
        throw new ApiError(400, "직원과 급여 월 정보가 필요합니다.");
      }
      await database
        .prepare(
          "DELETE FROM payroll_payments WHERE employee_id = ? AND month = ?",
        )
        .bind(employeeId, month)
        .run();
      return jsonResponse({ ok: true });
    }

    if (path.startsWith("/api/")) {
      return jsonResponse({ error: "요청 경로를 찾을 수 없습니다." }, 404);
    }
    return jsonResponse({ error: "지원하지 않는 요청 방식입니다." }, 405);
  } catch (error) {
    if (error instanceof ApiError) {
      return jsonResponse({ error: error.message }, error.status);
    }
    console.error("D1 API request failed", error);
    return jsonResponse(
      { error: "공유 데이터 저장소 요청에 실패했습니다." },
      500,
    );
  }
}

export { handleApiRequest };
