import {
  APARTMENTS,
  isBillingTiming,
  isInteriorWashesPerPeriod,
  isMobilePhoneNumber,
  isPaymentMethod,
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
  VehicleWashStatusResult,
  VehicleWashRecord,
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
  weekdays_json: string;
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
  memo: string;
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
): InteriorWashesPerPeriod | null {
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
  const interiorWashesPerPeriod = parseInteriorWashesPerPeriod(
    value.interiorWashesPerPeriod,
    value.service,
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
    weekdays.length === 0 ||
    !weekdays.every(
      (weekday): weekday is string =>
        typeof weekday === "string" && WEEKDAY_NAMES.includes(weekday),
    ) ||
    !isManagementPeriod(value.managementPeriod) ||
    !isWashFrequency(value.washFrequency) ||
    !isService(value.service) ||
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
    weekdays,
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
    payments,
  ] =
    await Promise.all([
    database
      .prepare(
        "SELECT id, is_active, billing_group_id, payer_vehicle_id, apartment_name, owner_phone, payer_phone, payer_names_json, apartment_building, parking_floor, plate, model, vehicle_size, color, external_cost, interior_cost, discount_cost, vat_applicable, payment_method, billing_timing, tax_invoice_required, business_registration_number, tax_invoice_email, management_period, wash_frequency, weekdays_json, start_date, service, interior_washes_per_period, note, created_at FROM vehicles ORDER BY created_at DESC",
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
        "SELECT vehicle_id, date, status, memo, updated_at FROM vehicle_wash_postponements ORDER BY date DESC",
      )
      .all<VehiclePostponementRow>(),
    database
      .prepare(
        "SELECT employee_id, month, paid_at FROM payroll_payments ORDER BY month DESC",
      )
      .all<PaymentRow>(),
  ]);

  return {
    vehicles: vehicles.results.map((row) => ({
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
      weekdays: parseJsonArray(row.weekdays_json, isString),
      startDate: row.start_date,
      service: row.service,
      interiorWashesPerPeriod: row.interior_washes_per_period,
      note: row.note,
      createdAt: row.created_at,
    })),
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
      memo: row.memo,
      updatedAt: row.updated_at,
    })),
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
            "INSERT INTO vehicles (id, is_active, billing_group_id, payer_vehicle_id, apartment_name, owner_phone, payer_phone, payer_names_json, apartment_building, parking_floor, plate, model, vehicle_size, color, external_cost, interior_cost, discount_cost, vat_applicable, payment_method, billing_timing, tax_invoice_required, business_registration_number, tax_invoice_email, management_period, wash_frequency, weekdays_json, start_date, service, interior_washes_per_period, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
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
            JSON.stringify(vehicle.weekdays),
            vehicle.startDate,
            vehicle.service,
            vehicle.interiorWashesPerPeriod,
            vehicle.note,
            vehicle.createdAt,
          );

      if (!linkedVehicleId) {
        await createVehicleStatement(null).run();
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
        await database.batch([newVehicleStatement]);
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
          "SELECT billing_group_id, payer_vehicle_id FROM vehicles WHERE id = ?",
        )
        .bind(vehicleId)
        .first<{
          billing_group_id: string | null;
          payer_vehicle_id: string | null;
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
          "UPDATE vehicles SET is_active = ?, billing_group_id = ?, payer_vehicle_id = ?, apartment_name = ?, owner_phone = ?, payer_phone = ?, payer_names_json = ?, apartment_building = ?, parking_floor = ?, plate = ?, model = ?, vehicle_size = ?, color = ?, external_cost = ?, interior_cost = ?, discount_cost = ?, vat_applicable = ?, payment_method = ?, billing_timing = ?, tax_invoice_required = ?, business_registration_number = ?, tax_invoice_email = ?, management_period = ?, wash_frequency = ?, weekdays_json = ?, start_date = ?, service = ?, interior_washes_per_period = ?, note = ? WHERE id = ?",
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
          JSON.stringify(vehicle.weekdays),
          vehicle.startDate,
          vehicle.service,
          vehicle.interiorWashesPerPeriod,
          vehicle.note,
          vehicleId,
        );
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
          ...(syncPayerPhoneStatement ? [syncPayerPhoneStatement] : []),
        ]);
      } else {
        await database.batch([
          updateVehicleStatement,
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
        !isVehicleWashStatus(body.status)
      ) {
        throw new ApiError(400, "차량과 세차 상태를 확인해 주세요.");
      }
      const memo = body.memo === undefined ? "" : body.memo;
      if (typeof memo !== "string" || memo.length > 5000) {
        throw new ApiError(400, "연기 메모는 5,000자 이내로 입력해 주세요.");
      }
      if (body.status === "postponed-other" && !memo.trim()) {
        throw new ApiError(400, "그외 연기 사유를 입력해 주세요.");
      }
      const vehicle = await database
        .prepare("SELECT id FROM vehicles WHERE id = ?")
        .bind(body.vehicleId)
        .first<{ id: string }>();
      if (!vehicle) {
        throw new ApiError(404, "차량을 찾을 수 없습니다.");
      }

      const updatedAt = new Date().toISOString();
      const savedMemo =
        body.status === "postponed-other" ? memo.trim() : "";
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
        await database.batch([
          database
            .prepare(
              "DELETE FROM vehicle_wash_records WHERE vehicle_id = ? AND date = ?",
            )
            .bind(body.vehicleId, body.date),
          database
            .prepare(
              "INSERT INTO vehicle_wash_postponements (vehicle_id, date, status, memo, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(vehicle_id, date) DO UPDATE SET status = excluded.status, memo = excluded.memo, updated_at = excluded.updated_at",
            )
            .bind(
              body.vehicleId,
              body.date,
              body.status,
              savedMemo,
              updatedAt,
            ),
        ]);
      }
      const result: VehicleWashStatusResult = {
        vehicleId: body.vehicleId,
        date: body.date,
        status: body.status,
        memo: savedMemo,
        updatedAt,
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
