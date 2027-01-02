import { useEffect, useMemo, useRef, useState } from "react";
import * as api from "./api";
import {
  APARTMENTS,
  BILLING_TIMINGS,
  MANAGEMENT_PERIODS,
  PAYMENT_METHODS,
  VEHICLE_SIZES,
  WASH_FREQUENCIES,
  adjustMonthlyWashDate,
  formatBusinessRegistrationNumber,
  formatPhoneNumber,
  getManagementPeriodEndDate,
  getManagementPeriodRange,
  getVehicleWashServiceOnDate,
  isBillingTiming,
  isInteriorWashesPerPeriod,
  isMobilePhoneNumber,
  isPaymentMethod,
  isService,
  isVehicleWashStatus,
  isVehicleSize,
  isVehicleScheduledOnDate,
  normalizePhoneNumber,
} from "./domain";
import type {
  BillingTiming,
  Employee,
  InteriorWashesPerPeriod,
  ManagementPeriod,
  PaymentMethod,
  PayrollPayment,
  Service,
  Vehicle,
  VehiclePostponementStatus,
  VehiclePostponementRecord,
  VehicleScheduleHorizon,
  VehicleSize,
  VehicleWashRecord,
  VehicleWashAddition,
  VehicleWashMemo,
  VehicleWashServiceOverride,
  VehicleWashCancellation,
  VehicleWashReschedule,
  VehicleWashStatus,
  VehicleWashStatusResult,
  VehicleScheduleBackupOverwrite,
  WashFrequency,
  WashLog,
} from "./domain";
import "./styles.css";

const WEEKDAYS = [
  { short: "월", full: "월요일" },
  { short: "화", full: "화요일" },
  { short: "수", full: "수요일" },
  { short: "목", full: "목요일" },
  { short: "금", full: "금요일" },
  { short: "토", full: "토요일" },
  { short: "일", full: "일요일" },
];

const CALENDAR_WEEKDAYS = [
  WEEKDAYS[6],
  WEEKDAYS[0],
  WEEKDAYS[1],
  WEEKDAYS[2],
  WEEKDAYS[3],
  WEEKDAYS[4],
  WEEKDAYS[5],
];

function sortWeekdaysSundayFirst(weekdays: string[]) {
  return [...weekdays].sort((a, b) => {
    const aIndex = CALENDAR_WEEKDAYS.findIndex((day) => day.short === a);
    const bIndex = CALENDAR_WEEKDAYS.findIndex((day) => day.short === b);
    return (aIndex < 0 ? CALENDAR_WEEKDAYS.length : aIndex) -
      (bIndex < 0 ? CALENDAR_WEEKDAYS.length : bIndex);
  });
}

function highlightSearchMatch(text: string, search: string) {
  const compactSearch = search
    .trim()
    .toLocaleLowerCase()
    .replace(/[\s-]/g, "");
  if (!compactSearch) return text;

  let compactText = "";
  let sourceIndex = 0;
  const sourceRanges: { start: number; end: number }[] = [];
  for (const character of text) {
    const start = sourceIndex;
    sourceIndex += character.length;
    const compactCharacter = character
      .toLocaleLowerCase()
      .replace(/[\s-]/g, "");
    compactText += compactCharacter;
    for (let index = 0; index < compactCharacter.length; index += 1) {
      sourceRanges.push({ start, end: sourceIndex });
    }
  }

  const matchStartIndex = compactText.indexOf(compactSearch);
  if (matchStartIndex < 0) return text;
  const matchStart = sourceRanges[matchStartIndex]?.start;
  const matchEnd =
    sourceRanges[matchStartIndex + compactSearch.length - 1]?.end;
  if (matchStart === undefined || matchEnd === undefined) return text;

  return (
    <>
      {text.slice(0, matchStart)}
      <mark className="vehicle-search-highlight">
        {text.slice(matchStart, matchEnd)}
      </mark>
      {text.slice(matchEnd)}
    </>
  );
}

const SERVICE_FILTER_OPTIONS: Service[] = [
  "standard",
  "interior",
  "inside-out",
  "premium",
];

const GUWOL_APARTMENT_NAMES: string[] = APARTMENTS.filter((apartment) =>
  apartment.value.startsWith("구월동"),
).map((apartment) => apartment.value);
const SONGDO_APARTMENT_NAMES: string[] = APARTMENTS.filter((apartment) =>
  apartment.value.startsWith("송도 그린워크"),
).map((apartment) => apartment.value);

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function localDateString(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const MANAGEMENT_PERIOD_ERROR_READS_KEY =
  "phantom.management-period-error-reads";

function loadManagementPeriodErrorReads() {
  try {
    const stored = window.localStorage.getItem(
      MANAGEMENT_PERIOD_ERROR_READS_KEY,
    );
    if (!stored) return { keys: new Set<string>(), error: "" };

    const parsed: unknown = JSON.parse(stored);
    if (
      !Array.isArray(parsed) ||
      parsed.some((key) => typeof key !== "string")
    ) {
      throw new Error("관리 주기 경고 읽음 상태가 올바르지 않습니다.");
    }
    return { keys: new Set(parsed), error: "" };
  } catch (error) {
    return {
      keys: new Set<string>(),
      error: errorMessage(
        error,
        "관리 주기 경고 읽음 상태를 불러오지 못했습니다.",
      ),
    };
  }
}

function effectiveVehicleScheduleHorizon(
  vehicle: Vehicle,
  horizon: VehicleScheduleHorizon | undefined,
): VehicleScheduleHorizon {
  if (vehicle.isRandomSchedule === true) {
    return {
      vehicleId: vehicle.id,
      throughDate: vehicle.startDate,
      updatedAt: "",
    };
  }
  if (horizon?.throughDate) return horizon;

  const todayDate = localDateString(new Date());
  const referenceDate =
    todayDate > vehicle.startDate ? todayDate : vehicle.startDate;
  const throughDate =
    getManagementPeriodEndDate(vehicle, referenceDate) ?? vehicle.startDate;
  return {
    vehicleId: vehicle.id,
    throughDate,
    updatedAt: "",
  };
}

function shiftDateByMonths(dateKey: string, months: number) {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDayOfMonth = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  date.setUTCDate(Math.min(day, lastDayOfMonth));
  return date.toISOString().slice(0, 10);
}

function defaultScheduleDateRange(dateKey: string) {
  return {
    startDate: shiftDateByMonths(dateKey, -2),
    endDate: shiftDateByMonths(dateKey, 2),
  };
}

function defaultVehicleScheduleDateRange(firstWashDate: string) {
  return {
    startDate: firstWashDate,
    endDate: shiftDateByMonths(localDateString(new Date()), 2),
  };
}

function dateAtDayOfMonth(dateKey: string, day: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey;
  const year = Number(dateKey.slice(0, 4));
  const month = Number(dateKey.slice(5, 7)) - 1;
  if (
    !Number.isInteger(day) ||
    day < 1 ||
    day > 31 ||
    !Number.isInteger(year) ||
    !Number.isInteger(month)
  ) {
    return dateKey;
  }
  const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${dateKey.slice(0, 7)}-${String(Math.min(day, lastDayOfMonth)).padStart(2, "0")}`;
}

function currentMonthString(date: Date) {
  return localDateString(date).slice(0, 7);
}

function formatWon(amount: number) {
  return `${new Intl.NumberFormat("ko-KR").format(amount)}원`;
}

function getPayday(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(year, monthNumber, 1);
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

type IconName =
  | "logo"
  | "grid"
  | "calendar"
  | "car"
  | "archive"
  | "users"
  | "credit"
  | "plus"
  | "bell"
  | "chevron"
  | "sparkle"
  | "clock"
  | "check"
  | "arrow"
  | "phone"
  | "menu";

function Icon({
  name,
  size = 20,
}: {
  name: IconName;
  size?: number;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  switch (name) {
    case "logo":
      return (
        <svg {...common}>
          <path d="M4 14.5 5.8 9a2 2 0 0 1 1.9-1.4h8.6A2 2 0 0 1 18.2 9l1.8 5.5" />
          <path d="M3 14.5h18v4a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1H6v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
          <path d="M6 14.5h12M7 11h10" />
          <circle cx="6.5" cy="15.5" r=".5" fill="currentColor" />
          <circle cx="17.5" cy="15.5" r=".5" fill="currentColor" />
        </svg>
      );
    case "grid":
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
        </svg>
      );
    case "calendar":
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
          <path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17" />
        </svg>
      );
    case "car":
      return (
        <svg {...common}>
          <path d="m4 14 1.5-5a2 2 0 0 1 1.9-1.5h9.2A2 2 0 0 1 18.5 9l1.5 5" />
          <path d="M3 14h18v4a1 1 0 0 1-1 1h-1.5a1 1 0 0 1-1-1v-1H6.5v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM6 14h12" />
          <circle cx="6" cy="15.5" r=".5" fill="currentColor" />
          <circle cx="18" cy="15.5" r=".5" fill="currentColor" />
        </svg>
      );
    case "archive":
      return (
        <svg {...common}>
          <path d="M4 4h16v5H4zM6 9v11h12V9M9 13h6" />
        </svg>
      );
    case "users":
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5a3.5 3.5 0 0 1 0 6.8M18 14a4.5 4.5 0 0 1 3 4.3V20" />
        </svg>
      );
    case "credit":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="M3 10h18M7 15h3" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "bell":
      return (
        <svg {...common}>
          <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
        </svg>
      );
    case "chevron":
      return (
        <svg {...common}>
          <path d="m9 18 6-6-6-6" />
        </svg>
      );
    case "sparkle":
      return (
        <svg {...common}>
          <path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />
        </svg>
      );
    case "clock":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <path d="m5 12 4 4L19 6" />
        </svg>
      );
    case "arrow":
      return (
        <svg {...common}>
          <path d="M7 17 17 7M7 7h10v10" />
        </svg>
      );
    case "phone":
      return (
        <svg {...common}>
          <path d="M7 3H5a2 2 0 0 0-2 2 16 16 0 0 0 16 16 2 2 0 0 0 2-2v-2l-5-2-2 3a13 13 0 0 1-7-7l3-2z" />
        </svg>
      );
    case "menu":
      return (
        <svg {...common}>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      );
  }
}

function formatDate(date: string) {
  if (!date) return "날짜를 선택해 주세요";
  const formatted = new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(new Date(`${date}T00:00:00`));
  return formatted.replace(/ ([월화수목금토일])$/, " ($1)");
}

function formatScheduleDate(date: string) {
  return formatDate(date);
}

function isManagementPeriod(value: unknown): value is ManagementPeriod {
  return MANAGEMENT_PERIODS.some((period) => period.value === value);
}

function isWashFrequency(value: unknown): value is WashFrequency {
  return WASH_FREQUENCIES.some((frequency) => frequency.value === value);
}

function managementPeriodLabel(
  period: ManagementPeriod | "",
  isRandomSchedule = false,
) {
  if (isRandomSchedule) return "랜덤 세차";
  return (
    MANAGEMENT_PERIODS.find((item) => item.value === period)?.label ??
    "선택해 주세요"
  );
}

function washFrequencyLabel(
  frequency: WashFrequency | "",
  isRandomSchedule = false,
) {
  if (isRandomSchedule) return "건별 등록";
  return (
    WASH_FREQUENCIES.find((item) => item.value === frequency)?.label ??
    "선택해 주세요"
  );
}

function apartmentRange(apartmentName: string) {
  const apartment = APARTMENTS.find((item) => item.value === apartmentName);
  return apartment
    ? `${apartment.firstBuilding}동~${apartment.lastBuilding}동`
    : "";
}

function apartmentLabel(apartmentName: string) {
  const range = apartmentRange(apartmentName);
  return range ? `${apartmentName} (${range})` : apartmentName;
}

function serviceLabel(service: Service | "simple") {
  switch (service) {
    case "simple":
      return "간편";
    case "interior":
      return "내부만";
    case "inside-out":
      return "외부+내부";
    case "premium":
      return "프리미엄";
    default:
      return "외부";
  }
}

function vehicleServiceLabel(
  vehicle: Pick<Vehicle, "service" | "interiorWashesPerPeriod" | "isRandomSchedule">,
) {
  const label = serviceLabel(vehicle.service);
  if (vehicle.isRandomSchedule === true && vehicle.service === "inside-out") {
    return `${label} · 매회 내부 포함`;
  }
  return vehicle.service === "inside-out" &&
    vehicle.interiorWashesPerPeriod !== null
    ? `${label} · 내부 ${vehicle.interiorWashesPerPeriod}회/관리주기`
    : label;
}

function combineWashMemoText(...values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].join(
    "\n",
  );
}

function vehicleWashMemoText(
  memo: Pick<VehicleWashMemo, "memo" | "specialNote"> | undefined,
) {
  return memo
    ? combineWashMemoText(memo.memo, memo.specialNote)
    : "";
}

function normalizeMobilePhoneInput(value: string) {
  const digits = normalizePhoneNumber(value).slice(0, 11);
  if (!digits || "010".startsWith(digits) || digits.startsWith("010")) {
    return digits;
  }
  return `010${digits}`.slice(0, 11);
}

function vehiclePlateClassName(plate: string) {
  const normalizedPlate = plate
    .trim()
    .replace(/\s+/g, "")
    .replace(
      /^(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)/,
      "",
    );
  return /^\d{2,3}[가-힣]/u.test(normalizedPlate)
    ? undefined
    : "vehicle-plate-missing-prefix";
}

function vehicleSizeLabel(vehicleSize: VehicleSize | null) {
  return (
    VEHICLE_SIZES.find((size) => size.value === vehicleSize)?.label ??
    "미선택"
  );
}

function formatVehiclePlate(plate: string) {
  const normalizedPlate = plate.trim().replace(/\s+/g, " ");
  const match = normalizedPlate.match(/^(.*[가-힣])\s*(\d{4})$/u);
  return match
    ? `${match[1].trimEnd()} ${match[2]}`
    : normalizedPlate;
}

type VehiclePlateConflict = {
  existingPlate: string;
  matchType: "exact" | "lastFour";
  lastFourDigits: string | null;
};

function findVehiclePlateConflict(
  plate: string,
  vehicles: Vehicle[],
  excludedVehicleId: string | null,
): VehiclePlateConflict | null {
  const normalizedPlate = plate.replace(/[\s-]/g, "").toLocaleUpperCase();
  if (!normalizedPlate) return null;

  const candidates = vehicles.filter(
    (vehicle) => vehicle.id !== excludedVehicleId,
  );
  const exactMatch = candidates.find(
    (vehicle) =>
      vehicle.plate.replace(/[\s-]/g, "").toLocaleUpperCase() ===
      normalizedPlate,
  );
  if (exactMatch) {
    return {
      existingPlate: exactMatch.plate,
      matchType: "exact",
      lastFourDigits: null,
    };
  }

  const digits = normalizedPlate.replace(/\D/g, "");
  if (digits.length < 4) return null;
  const lastFourDigits = digits.slice(-4);
  const suffixMatch = candidates.find((vehicle) => {
    const existingDigits = vehicle.plate.replace(/\D/g, "");
    return (
      existingDigits.length >= 4 &&
      existingDigits.slice(-4) === lastFourDigits
    );
  });
  return suffixMatch
    ? {
        existingPlate: suffixMatch.plate,
        matchType: "lastFour",
        lastFourDigits,
      }
    : null;
}

function vehiclePlateConflictMessage(
  plate: string,
  conflict: VehiclePlateConflict,
) {
  return conflict.matchType === "exact"
    ? `입력한 차량번호(${formatVehiclePlate(plate)})와 등록된 차량번호(${formatVehiclePlate(conflict.existingPlate)})가 같습니다.`
    : `뒷자리 숫자 4자리(${conflict.lastFourDigits})가 등록된 차량번호(${formatVehiclePlate(conflict.existingPlate)})와 같습니다.`;
}

type PendingVehicleRegistration = {
  vehicle: Vehicle;
  linkedVehicleId: string | null;
  plateConflict: VehiclePlateConflict | null;
};

type ApartmentName = (typeof APARTMENTS)[number]["value"];

function managementPeriodCostMultiplier(
  period: ManagementPeriod | "",
  isRandomSchedule = false,
) {
  if (isRandomSchedule) return 1;
  return period === "eightWeeks" || period === "twoMonths" ? 2 : 1;
}

type VehicleCostDetails = Pick<
  Vehicle,
  | "externalCost"
  | "interiorCost"
  | "discountCost"
  | "managementPeriod"
  | "isRandomSchedule"
  | "vatApplicable"
>;

function vehicleNetCost(
  vehicle: VehicleCostDetails,
) {
  return (
    (vehicle.externalCost + vehicle.interiorCost - vehicle.discountCost) *
    managementPeriodCostMultiplier(
      vehicle.managementPeriod,
      vehicle.isRandomSchedule === true,
    )
  );
}

function vehicleCostBasisLabel(
  vehicle: Pick<Vehicle, "managementPeriod" | "isRandomSchedule">,
) {
  return vehicle.isRandomSchedule === true
    ? "1회 세차"
    : `${managementPeriodLabel(vehicle.managementPeriod)} 관리 주기`;
}

function vehicleVatCost(vehicle: VehicleCostDetails) {
  return vehicle.vatApplicable ? Math.round(vehicleNetCost(vehicle) / 10) : 0;
}

function vehicleTotalCost(vehicle: VehicleCostDetails) {
  return vehicleNetCost(vehicle) + vehicleVatCost(vehicle);
}

function costInputNumber(value: string) {
  return value === "" ? 0 : Number(value);
}

function normalizeCostInput(value: string) {
  return value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
}

function parsePayerNamesInput(value: string) {
  const names = value
    .split(/\r?\n/)
    .map((name) => name.trim())
    .filter(Boolean);
  const normalizedNames = new Set<string>();
  return names.filter((name) => {
    const normalizedName = name.toLocaleLowerCase();
    if (normalizedNames.has(normalizedName)) return false;
    normalizedNames.add(normalizedName);
    return true;
  });
}

const initialForm = {
  isActive: true,
  apartmentName: "",
  ownerPhone: "010",
  payerVehicleId: "",
  apartmentBuilding: "",
  parkingFloor: "B2",
  plate: "",
  model: "",
  vehicleSize: "regular" as VehicleSize | "",
  color: "",
  externalCost: "",
  interiorCost: "",
  discountCost: "",
  vatApplicable: false,
  paymentMethod: "transfer" as PaymentMethod | "",
  billingTiming: "" as BillingTiming | "",
  payerNames: "",
  taxInvoiceRequired: false,
  businessRegistrationNumber: "",
  taxInvoiceEmail: "",
  managementPeriod: "fourWeeks" as ManagementPeriod | "",
  washFrequency: "" as WashFrequency | "",
  isRandomSchedule: false,
  weekdays: [] as string[],
  monthlyDay: "" as number | "",
  startDate: "",
  service: "standard" as Service | "",
  interiorWashesPerPeriod: "" as InteriorWashesPerPeriod | "",
  note: "",
};

const PARKING_FLOORS = ["B1", "B2"];
const VEHICLE_BACKUP_FORMAT = "phantom-vehicle-backup";

function isBackupDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function getVehicleScheduleDates(
  vehicle: Vehicle,
  throughDate: string,
  reschedules: VehicleWashReschedule[],
  cancellations: VehicleWashCancellation[],
  additions: VehicleWashAddition[],
): string[] {
  if (!isBackupDate(vehicle.startDate) || !isBackupDate(throughDate)) {
    throw new Error(
      `${formatVehiclePlate(vehicle.plate)} 차량의 세차 일정 비교 날짜가 올바르지 않습니다.`,
    );
  }
  const vehicleReschedules = reschedules.filter(
    (reschedule) => reschedule.vehicleId === vehicle.id,
  );
  const vehicleCancellations = cancellations.filter(
    (cancellation) => cancellation.vehicleId === vehicle.id,
  );
  const vehicleAdditions = additions.filter(
    (addition) => addition.vehicleId === vehicle.id,
  );
  const candidates = new Set<string>();
  const cursor = new Date(`${vehicle.startDate}T00:00:00.000Z`);
  while (cursor.toISOString().slice(0, 10) <= throughDate) {
    const date = cursor.toISOString().slice(0, 10);
    candidates.add(date);
    if (date === throughDate) break;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  vehicleReschedules
    .filter((reschedule) => reschedule.rescheduledDate <= throughDate)
    .forEach((reschedule) => candidates.add(reschedule.rescheduledDate));
  vehicleAdditions
    .filter((addition) => addition.date <= throughDate)
    .forEach((addition) => candidates.add(addition.date));

  return [...candidates]
    .filter((date) =>
      isVehicleScheduledOnDate(
        vehicle,
        date,
        vehicleReschedules,
        throughDate,
        vehicleCancellations,
        vehicleAdditions,
      ),
    )
    .sort();
}

function vehicleWashStatusLabel(status: VehicleWashStatus): string {
  if (status === "completed") return "세차 완료";
  if (status === "postponed") return "일정 연기";
  if (status === "postponed_completed") return "연기 완료";
  return "세차 예정";
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isVehicleBackupEntry(value: unknown): value is Vehicle {
  if (!isObjectRecord(value)) {
    return false;
  }
  const vehicle = value;
  const stringFields = [
    "id",
    "apartmentName",
    "ownerPhone",
    "payerPhone",
    "apartmentBuilding",
    "parkingFloor",
    "plate",
    "model",
    "color",
    "businessRegistrationNumber",
    "taxInvoiceEmail",
    "startDate",
    "note",
    "createdAt",
  ];
  const optionalStringFields = ["billingGroupId", "payerVehicleId"];
  const numberFields = [
    "externalCost",
    "interiorCost",
    "discountCost",
  ];
  return (
    stringFields.every((field) => typeof vehicle[field] === "string") &&
    typeof vehicle.id === "string" &&
    vehicle.id.length > 0 &&
    optionalStringFields.every(
      (field) =>
        vehicle[field] === null || typeof vehicle[field] === "string",
    ) &&
    numberFields.every(
      (field) =>
        typeof vehicle[field] === "number" &&
        Number.isSafeInteger(vehicle[field]),
    ) &&
    typeof vehicle.isActive === "boolean" &&
    typeof vehicle.vatApplicable === "boolean" &&
    typeof vehicle.taxInvoiceRequired === "boolean" &&
    Array.isArray(vehicle.payerNames) &&
    vehicle.payerNames.every((name) => typeof name === "string") &&
    Array.isArray(vehicle.weekdays) &&
    vehicle.weekdays.every((day) => typeof day === "string") &&
    (vehicle.vehicleSize === null ||
      typeof vehicle.vehicleSize === "string") &&
    (vehicle.paymentMethod === null ||
      typeof vehicle.paymentMethod === "string") &&
    (vehicle.billingTiming === null ||
      typeof vehicle.billingTiming === "string") &&
    (vehicle.interiorWashesPerPeriod === null ||
      vehicle.interiorWashesPerPeriod === 1 ||
      vehicle.interiorWashesPerPeriod === 2) &&
    typeof vehicle.managementPeriod === "string" &&
    typeof vehicle.washFrequency === "string" &&
    (vehicle.isRandomSchedule === undefined ||
      typeof vehicle.isRandomSchedule === "boolean") &&
    (vehicle.monthlyDay === undefined ||
      vehicle.monthlyDay === null ||
      (typeof vehicle.monthlyDay === "number" &&
        Number.isInteger(vehicle.monthlyDay) &&
        vehicle.monthlyDay >= 1 &&
        vehicle.monthlyDay <= 31)) &&
    typeof vehicle.service === "string"
  );
}

function isVehicleWashRecordBackupEntry(
  value: unknown,
): value is VehicleWashRecord {
  return (
    isObjectRecord(value) &&
    typeof value.vehicleId === "string" &&
    value.vehicleId.length > 0 &&
    isBackupDate(value.date) &&
    typeof value.completedAt === "string"
  );
}

function isVehiclePostponementBackupEntry(
  value: unknown,
): value is VehiclePostponementRecord {
  return (
    isObjectRecord(value) &&
    typeof value.vehicleId === "string" &&
    value.vehicleId.length > 0 &&
    isBackupDate(value.date) &&
    (value.status === "postponed" ||
      value.status === "postponed_completed") &&
    typeof value.updatedAt === "string"
  );
}

type VehicleWashMemoBackupEntry = Omit<VehicleWashMemo, "specialNote"> & {
  specialNote?: string;
};

function isVehicleWashMemoBackupEntry(
  value: unknown,
): value is VehicleWashMemoBackupEntry {
  return (
    isObjectRecord(value) &&
    typeof value.vehicleId === "string" &&
    value.vehicleId.length > 0 &&
    isBackupDate(value.date) &&
    typeof value.memo === "string" &&
    value.memo.length <= 5000 &&
    (value.specialNote === undefined ||
      (typeof value.specialNote === "string" &&
        value.specialNote.length <= 10001)) &&
    typeof value.updatedAt === "string"
  );
}

function isVehicleWashRescheduleBackupEntry(
  value: unknown,
): value is VehicleWashReschedule {
  return (
    isObjectRecord(value) &&
    typeof value.vehicleId === "string" &&
    value.vehicleId.length > 0 &&
    isBackupDate(value.scheduledDate) &&
    isBackupDate(value.rescheduledDate) &&
    value.scheduledDate !== value.rescheduledDate &&
    typeof value.updatedAt === "string"
  );
}

function isVehicleWashCancellationBackupEntry(
  value: unknown,
): value is VehicleWashCancellation {
  return (
    isObjectRecord(value) &&
    typeof value.vehicleId === "string" &&
    value.vehicleId.length > 0 &&
    isBackupDate(value.scheduledDate) &&
    typeof value.canceledAt === "string"
  );
}

function isVehicleWashAdditionBackupEntry(
  value: unknown,
): value is VehicleWashAddition {
  return (
    isObjectRecord(value) &&
    typeof value.vehicleId === "string" &&
    value.vehicleId.length > 0 &&
    isBackupDate(value.date) &&
    typeof value.createdAt === "string"
  );
}

function isVehicleWashServiceOverrideBackupEntry(
  value: unknown,
): value is VehicleWashServiceOverride {
  return (
    isObjectRecord(value) &&
    typeof value.vehicleId === "string" &&
    value.vehicleId.length > 0 &&
    isBackupDate(value.date) &&
    (value.service === "standard" ||
      value.service === "interior" ||
      value.service === "inside-out" ||
      value.service === "simple") &&
    typeof value.updatedAt === "string"
  );
}

function isVehicleScheduleHorizonBackupEntry(
  value: unknown,
): value is VehicleScheduleHorizon {
  return (
    isObjectRecord(value) &&
    typeof value.vehicleId === "string" &&
    value.vehicleId.length > 0 &&
    isBackupDate(value.throughDate) &&
    typeof value.updatedAt === "string"
  );
}

function isArrayOf<T>(
  value: unknown,
  isEntry: (entry: unknown) => entry is T,
): value is T[] {
  return Array.isArray(value) && value.every(isEntry);
}

function hasDuplicateBackupEntries<T>(
  entries: T[],
  keyFor: (entry: T) => string,
): boolean {
  return new Set(entries.map(keyFor)).size !== entries.length;
}

function orderBackupVehicles(vehicles: Vehicle[]): Vehicle[] {
  const vehiclesById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const ordered: Vehicle[] = [];

  function visit(vehicle: Vehicle) {
    if (visited.has(vehicle.id)) return;
    if (visiting.has(vehicle.id)) {
      throw new Error("백업의 묶음 차량 연결이 순환되어 복원할 수 없습니다.");
    }
    visiting.add(vehicle.id);
    const payerVehicle = vehicle.payerVehicleId
      ? vehiclesById.get(vehicle.payerVehicleId)
      : undefined;
    if (payerVehicle) visit(payerVehicle);
    visiting.delete(vehicle.id);
    visited.add(vehicle.id);
    ordered.push(vehicle);
  }

  vehicles.forEach(visit);
  return ordered;
}

export default function Home() {
  const [activeView, setActiveView] = useState<
    "schedule" | "vehicles" | "payroll" | "backup"
  >("schedule");
  const [isCreatingVehicle, setIsCreatingVehicle] = useState(false);
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [form, setForm] = useState(initialForm);
  const [pendingVehicleRegistration, setPendingVehicleRegistration] =
    useState<PendingVehicleRegistration | null>(null);
  const [isSavingVehicle, setIsSavingVehicle] = useState(false);
  const [deletingVehicleId, setDeletingVehicleId] = useState<string | null>(
    null,
  );
  const [isImportingBackup, setIsImportingBackup] = useState(false);
  const [isOverwritingBackupSchedule, setIsOverwritingBackupSchedule] =
    useState(false);
  const [backupNotice, setBackupNotice] = useState("");
  const [backupScheduleConflict, setBackupScheduleConflict] = useState<{
    vehicle: Vehicle;
    overwrite: VehicleScheduleBackupOverwrite;
    backupOnlyDates: string[];
    currentOnlyDates: string[];
    sharedDateCount: number;
    rescheduleConflict?: {
      backupReschedule: VehicleWashReschedule;
      currentDescription: string;
    };
  } | null>(null);
  const [backupNoticeType, setBackupNoticeType] = useState<
    "success" | "error"
  >("success");
  const backupInputRef = useRef<HTMLInputElement>(null);
  const backupScheduleConflictResolverRef = useRef<
    ((resolution: "overwrite" | "keep") => void) | null
  >(null);
  const lastAlertedVehiclePlateConflictRef = useRef<string | null>(null);
  const [registrationError, setRegistrationError] = useState("");
  const [registrationValidationError, setRegistrationValidationError] =
    useState("");
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [selectedVehicleApartments, setSelectedVehicleApartments] = useState<
    ApartmentName[]
  >(APARTMENTS.map((apartment) => apartment.value));
  const [vehicleSearch, setVehicleSearch] = useState("");
  const [vehiclePaymentMethodFilter, setVehiclePaymentMethodFilter] =
    useState("");
  const [vehicleBillingTimingFilter, setVehicleBillingTimingFilter] =
    useState("");
  const [vehicleManagementPeriodFilter, setVehicleManagementPeriodFilter] =
    useState("");
  const [vehicleWashFrequencyFilter, setVehicleWashFrequencyFilter] =
    useState("");
  const [vehicleServiceFilter, setVehicleServiceFilter] = useState("");
  const [vehicleStatusFilter, setVehicleStatusFilter] = useState("");
  const [payerVehicleSearch, setPayerVehicleSearch] = useState("");
  const [dismissedVehicleSearchFallback, setDismissedVehicleSearchFallback] =
    useState("");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [logs, setLogs] = useState<WashLog[]>([]);
  const [vehicleWashRecords, setVehicleWashRecords] = useState<
    VehicleWashRecord[]
  >([]);
  const [vehiclePostponements, setVehiclePostponements] = useState<
    VehiclePostponementRecord[]
  >([]);
  const [vehicleWashMemos, setVehicleWashMemos] = useState<VehicleWashMemo[]>(
    [],
  );
  const [vehicleWashReschedules, setVehicleWashReschedules] = useState<
    VehicleWashReschedule[]
  >([]);
  const [vehicleWashCancellations, setVehicleWashCancellations] = useState<
    VehicleWashCancellation[]
  >([]);
  const [vehicleWashAdditions, setVehicleWashAdditions] = useState<
    VehicleWashAddition[]
  >([]);
  const [vehicleWashServiceOverrides, setVehicleWashServiceOverrides] =
    useState<VehicleWashServiceOverride[]>([]);
  const [vehicleScheduleHorizons, setVehicleScheduleHorizons] = useState<
    VehicleScheduleHorizon[]
  >([]);
  const [payments, setPayments] = useState<PayrollPayment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeType, setNoticeType] = useState<"success" | "error">("success");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const vehicleSearchTerm = vehicleSearch.trim().toLocaleLowerCase();
  const compactVehicleSearchTerm = vehicleSearchTerm.replace(/[\s-]/g, "");
  const matchesVehicleSearch = (vehicle: Vehicle) => {
    if (!vehicleSearchTerm) return true;
    const payerVehicle = vehicle.payerVehicleId
      ? vehicles.find((item) => item.id === vehicle.payerVehicleId)
      : vehicle;
    const searchText = [
      vehicle.plate,
      vehicle.model,
      vehicleSizeLabel(vehicle.vehicleSize),
      vehicle.apartmentName,
      vehicle.apartmentBuilding,
      vehicle.parkingFloor,
      vehicle.ownerPhone,
      vehicle.payerPhone,
      ...(payerVehicle?.payerNames ?? vehicle.payerNames),
    ]
      .join(" ")
      .toLocaleLowerCase();
    return (
      searchText.includes(vehicleSearchTerm) ||
      searchText.replace(/[\s-]/g, "").includes(compactVehicleSearchTerm)
    );
  };
  const matchesSelectedApartment = (vehicle: Vehicle) =>
    selectedVehicleApartments.some(
      (apartmentName) => apartmentName === vehicle.apartmentName,
    );
  const hasVehicleConditionFilters = Boolean(
    selectedVehicleApartments.length !== APARTMENTS.length ||
      vehiclePaymentMethodFilter ||
      vehicleBillingTimingFilter ||
      vehicleManagementPeriodFilter ||
      vehicleWashFrequencyFilter ||
      vehicleServiceFilter ||
      vehicleStatusFilter,
  );
  const matchesVehicleConditions = (vehicle: Vehicle) => {
    const payerVehicle = vehicle.payerVehicleId
      ? vehicles.find((item) => item.id === vehicle.payerVehicleId)
      : vehicle;
    return (
      (!vehiclePaymentMethodFilter ||
        payerVehicle?.paymentMethod === vehiclePaymentMethodFilter) &&
      (!vehicleBillingTimingFilter ||
        payerVehicle?.billingTiming === vehicleBillingTimingFilter) &&
      (!vehicleManagementPeriodFilter ||
        (vehicle.isRandomSchedule !== true &&
          vehicle.managementPeriod === vehicleManagementPeriodFilter)) &&
      (!vehicleWashFrequencyFilter ||
        (vehicle.isRandomSchedule !== true &&
          vehicle.washFrequency === vehicleWashFrequencyFilter)) &&
      (!vehicleServiceFilter || vehicle.service === vehicleServiceFilter) &&
      (!vehicleStatusFilter ||
        (vehicleStatusFilter === "active"
          ? vehicle.isActive
          : !vehicle.isActive))
    );
  };
  const directSearchMatches = vehicleSearchTerm
    ? vehicles.filter(
        (vehicle) =>
          matchesSelectedApartment(vehicle) &&
          matchesVehicleConditions(vehicle) &&
          matchesVehicleSearch(vehicle),
      )
    : [];
  const directMatchIds = new Set(
    directSearchMatches.map((vehicle) => vehicle.id),
  );
  const matchedBillingGroupIds = new Set(
    directSearchMatches
      .map((vehicle) => vehicle.billingGroupId)
      .filter((billingGroupId): billingGroupId is string =>
        Boolean(billingGroupId),
      ),
  );
  const filteredVehicles = vehicles.filter((vehicle) => {
    if (!matchesVehicleConditions(vehicle)) return false;
    if (!vehicleSearchTerm) return matchesSelectedApartment(vehicle);
    return (
      directMatchIds.has(vehicle.id) ||
      Boolean(
        vehicle.billingGroupId &&
          matchedBillingGroupIds.has(vehicle.billingGroupId),
      )
    );
  });
  const shouldOfferAllApartmentSearch =
    Boolean(vehicleSearchTerm) &&
    vehicles.length > 0 &&
    filteredVehicles.length === 0 &&
    selectedVehicleApartments.length < APARTMENTS.length &&
    dismissedVehicleSearchFallback !== vehicleSearchTerm;
  const editingVehicle =
    vehicles.find((vehicle) => vehicle.id === editingVehicleId) ?? null;
  const vehiclePlateConflict = findVehiclePlateConflict(
    form.plate,
    vehicles,
    editingVehicleId,
  );
  const vehiclePlateConflictAlertKey =
    isCreatingVehicle &&
    !editingVehicleId &&
    vehiclePlateConflict?.matchType === "exact"
      ? `${form.plate.replace(/[\s-]/g, "").toLocaleUpperCase()}:${vehiclePlateConflict.existingPlate.replace(/[\s-]/g, "").toLocaleUpperCase()}`
      : "";
  const vehiclePlateConflictAlertMessage = vehiclePlateConflict
    ? vehiclePlateConflictMessage(form.plate.trim(), vehiclePlateConflict)
    : "";
  useEffect(() => {
    if (!vehiclePlateConflictAlertKey) {
      lastAlertedVehiclePlateConflictRef.current = null;
      return;
    }
    if (
      lastAlertedVehiclePlateConflictRef.current ===
      vehiclePlateConflictAlertKey
    ) {
      return;
    }
    lastAlertedVehiclePlateConflictRef.current = vehiclePlateConflictAlertKey;
    setRegistrationValidationError(vehiclePlateConflictAlertMessage);
  }, [vehiclePlateConflictAlertKey, vehiclePlateConflictAlertMessage]);
  const payerVehicleSearchTerm = payerVehicleSearch
    .trim()
    .toLocaleLowerCase()
    .replace(/[\s-]/g, "");
  const matchingPayerVehicles = payerVehicleSearchTerm
    ? vehicles.filter((vehicle) => {
        if (
          vehicle.id === editingVehicleId ||
          vehicle.payerVehicleId !== null
        ) {
          return false;
        }
        const compactPlate = vehicle.plate
          .toLocaleLowerCase()
          .replace(/[\s-]/g, "");
        return compactPlate.includes(payerVehicleSearchTerm);
      })
    : [];
  const selectedPayerVehicle =
    vehicles.find((vehicle) => vehicle.id === form.payerVehicleId) ?? null;
  const selectedPayerPhone = selectedPayerVehicle
    ? selectedPayerVehicle.payerPhone || selectedPayerVehicle.ownerPhone
    : "";
  const ownerPhoneOptional =
    Boolean(form.payerVehicleId) && isMobilePhoneNumber(selectedPayerPhone);

  async function refreshData() {
    setIsLoading(true);
    setLoadError(false);
    try {
      const state = await api.loadAppState();
      setVehicles(state.vehicles);
      setEmployees(state.employees);
      setLogs(state.logs);
      setVehicleWashRecords(state.vehicleWashRecords);
      setVehiclePostponements(state.vehiclePostponements);
      setVehicleWashMemos(state.vehicleWashMemos);
      setVehicleWashReschedules(state.vehicleWashReschedules);
      setVehicleWashCancellations(state.vehicleWashCancellations);
      setVehicleWashAdditions(state.vehicleWashAdditions);
      setVehicleWashServiceOverrides(state.vehicleWashServiceOverrides);
      setVehicleScheduleHorizons(state.vehicleScheduleHorizons);
      setPayments(state.payments);
      setNotice("");
    } catch (error) {
      setLoadError(true);
      setNotice(errorMessage(error, "공유 데이터를 불러오지 못했습니다."));
    } finally {
      setIsLoading(false);
    }
  }

  function exportWorkspaceBackup() {
    if (
      !window.confirm(
        "백업에는 차량번호, 연락처, 결제 정보와 세차 일정 기록이 포함됩니다. 안전한 위치에 보관하시겠습니까?",
      )
    ) {
      return;
    }
    const backup = {
      format: VEHICLE_BACKUP_FORMAT,
      version: 7,
      exportedAt: new Date().toISOString(),
      vehicles,
      vehicleWashRecords,
      vehiclePostponements,
      vehicleWashMemos,
      vehicleWashReschedules,
      vehicleWashCancellations,
      vehicleWashAdditions,
      vehicleWashServiceOverrides,
      vehicleScheduleHorizons,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `phantom-backup-${localDateString(new Date())}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    const scheduleEntryCount =
      vehicleWashRecords.length +
      vehiclePostponements.length +
      vehicleWashMemos.length +
      vehicleWashReschedules.length +
      vehicleWashCancellations.length +
      vehicleWashAdditions.length +
      vehicleWashServiceOverrides.length +
      vehicleScheduleHorizons.length;
    setBackupNotice(
      `차량 ${vehicles.length}대와 세차 일정 정보 ${scheduleEntryCount}건을 백업했습니다.`,
    );
    setBackupNoticeType("success");
  }

  async function importWorkspaceBackup(file: File | null) {
    if (!file) return;
    let appliedCount = 0;
    let progressCount = 0;
    let currentBackupAction = "";
    setIsImportingBackup(true);
    setBackupNotice("");
    setBackupScheduleConflict(null);
    try {
      if (file.size > 50 * 1024 * 1024) {
        throw new Error("백업 파일은 50MB 이하만 업로드할 수 있습니다.");
      }
      const parsed: unknown = JSON.parse(await file.text());
      if (!isObjectRecord(parsed)) {
        throw new Error("백업 파일 형식이 올바르지 않습니다.");
      }
      const backup = parsed;
      if (
        backup.format !== VEHICLE_BACKUP_FORMAT ||
        (backup.version !== 1 &&
          backup.version !== 2 &&
          backup.version !== 3 &&
          backup.version !== 4 &&
          backup.version !== 5 &&
          backup.version !== 6 &&
          backup.version !== 7) ||
        !isArrayOf(backup.vehicles, isVehicleBackupEntry) ||
        backup.vehicles.length === 0 ||
        backup.vehicles.length > 1000
      ) {
        throw new Error(
          "지원하는 Phantom 백업 파일이 아니거나 차량 정보가 없습니다.",
        );
      }
      const backupVehicles = backup.vehicles.map((vehicle) => ({
        ...vehicle,
        monthlyDay:
          vehicle.monthlyDay ??
          (vehicle.washFrequency === "monthly"
            ? Number(vehicle.startDate.slice(8, 10))
            : null),
      }));
      let backupWashRecords: VehicleWashRecord[] = [];
      let backupPostponements: VehiclePostponementRecord[] = [];
      let backupMemos: VehicleWashMemo[] = [];
      let backupReschedules: VehicleWashReschedule[] = [];
      let backupCancellations: VehicleWashCancellation[] = [];
      let backupAdditions: VehicleWashAddition[] = [];
      let backupServiceOverrides: VehicleWashServiceOverride[] = [];
      let backupHorizons: VehicleScheduleHorizon[] = [];
      if (
        backup.version === 2 ||
        backup.version === 3 ||
        backup.version === 4 ||
        backup.version === 5 ||
        backup.version === 6 ||
        backup.version === 7
      ) {
        if (
          !isArrayOf(backup.vehicleWashRecords, isVehicleWashRecordBackupEntry) ||
          !isArrayOf(
            backup.vehiclePostponements,
            isVehiclePostponementBackupEntry,
          ) ||
          !isArrayOf(backup.vehicleWashMemos, isVehicleWashMemoBackupEntry) ||
          !isArrayOf(
            backup.vehicleWashReschedules,
            isVehicleWashRescheduleBackupEntry,
          ) ||
          !isArrayOf(
            backup.vehicleScheduleHorizons,
            isVehicleScheduleHorizonBackupEntry,
          )
        ) {
          throw new Error("백업의 세차 일정 정보 형식이 올바르지 않습니다.");
        }
        backupWashRecords = backup.vehicleWashRecords;
        backupPostponements = backup.vehiclePostponements;
        backupMemos = backup.vehicleWashMemos.map((memo) => ({
          ...memo,
          memo: "",
          specialNote: combineWashMemoText(
            memo.memo,
            memo.specialNote ?? "",
          ),
        }));
        backupReschedules = backup.vehicleWashReschedules;
        backupHorizons = backup.vehicleScheduleHorizons;
        if (
          backup.version === 3 ||
          backup.version === 4 ||
          backup.version === 5 ||
          backup.version === 6 ||
          backup.version === 7
        ) {
          const cancellationEntries = backup.vehicleWashCancellations;
          if (
            !isArrayOf(
              cancellationEntries,
              isVehicleWashCancellationBackupEntry,
            )
          ) {
            throw new Error("백업의 일정 삭제 정보 형식이 올바르지 않습니다.");
          }
          backupCancellations = cancellationEntries;
        }
        if (
          backup.version === 4 ||
          backup.version === 5 ||
          backup.version === 6 ||
          backup.version === 7
        ) {
          const additionEntries = backup.vehicleWashAdditions;
          if (!isArrayOf(additionEntries, isVehicleWashAdditionBackupEntry)) {
            throw new Error("백업의 일정 추가 정보 형식이 올바르지 않습니다.");
          }
          backupAdditions = additionEntries;
        }
        if (
          backup.version === 5 ||
          backup.version === 6 ||
          backup.version === 7
        ) {
          const serviceOverrideEntries = backup.vehicleWashServiceOverrides;
          if (
            !isArrayOf(
              serviceOverrideEntries,
              isVehicleWashServiceOverrideBackupEntry,
            )
          ) {
            throw new Error("백업의 날짜별 세차 종류 정보 형식이 올바르지 않습니다.");
          }
          backupServiceOverrides = serviceOverrideEntries;
        }
      }
      const uniqueIds = new Set(backupVehicles.map((vehicle) => vehicle.id));
      if (uniqueIds.size !== backupVehicles.length) {
        throw new Error("백업 파일에 중복된 차량 ID가 있습니다.");
      }
      const backupVehicleIds = new Set(uniqueIds);
      const statusKeys = [
        ...backupWashRecords.map((record) => `${record.vehicleId}:${record.date}`),
        ...backupPostponements.map(
          (record) => `${record.vehicleId}:${record.date}`,
        ),
      ];
      if (
        statusKeys.some((key) => {
          const [vehicleId, date] = key.split(":");
          return !backupVehicleIds.has(vehicleId) || !isBackupDate(date);
        }) ||
        new Set(statusKeys).size !== statusKeys.length ||
        backupMemos.some((memo) => !backupVehicleIds.has(memo.vehicleId)) ||
        hasDuplicateBackupEntries(
          backupMemos,
          (memo) => `${memo.vehicleId}:${memo.date}`,
        ) ||
        backupReschedules.some(
          (reschedule) => !backupVehicleIds.has(reschedule.vehicleId),
        ) ||
        hasDuplicateBackupEntries(
          backupReschedules,
          (reschedule) =>
            `${reschedule.vehicleId}:${reschedule.scheduledDate}`,
        ) ||
        backupCancellations.some(
          (cancellation) => !backupVehicleIds.has(cancellation.vehicleId),
        ) ||
        hasDuplicateBackupEntries(
          backupCancellations,
          (cancellation) =>
            `${cancellation.vehicleId}:${cancellation.scheduledDate}`,
        ) ||
        backupAdditions.some(
          (addition) => !backupVehicleIds.has(addition.vehicleId),
        ) ||
        hasDuplicateBackupEntries(
          backupAdditions,
          (addition) => `${addition.vehicleId}:${addition.date}`,
        ) ||
        backupAdditions.some((addition) =>
          backupCancellations.some(
            (cancellation) =>
              cancellation.vehicleId === addition.vehicleId &&
              cancellation.scheduledDate === addition.date,
          ),
        ) ||
        backupServiceOverrides.some(
          (override) => !backupVehicleIds.has(override.vehicleId),
        ) ||
        hasDuplicateBackupEntries(
          backupServiceOverrides,
          (override) => `${override.vehicleId}:${override.date}`,
        ) ||
        backupHorizons.some(
          (horizon) => !backupVehicleIds.has(horizon.vehicleId),
        ) ||
        hasDuplicateBackupEntries(backupHorizons, (horizon) => horizon.vehicleId)
      ) {
        throw new Error("백업의 세차 일정이 차량 정보와 일치하지 않습니다.");
      }
      const orderedVehicles = orderBackupVehicles(backupVehicles);
      const existingIds = new Set(vehicles.map((vehicle) => vehicle.id));
      const currentVehiclesById = new Map(
        vehicles.map((vehicle) => [vehicle.id, vehicle]),
      );
      const updateCount = backupVehicles.filter((vehicle) =>
        existingIds.has(vehicle.id),
      ).length;
      const createCount = backupVehicles.length - updateCount;
      const scheduleEntryCount =
        backupWashRecords.length +
        backupPostponements.length +
        backupMemos.length +
        backupReschedules.length +
        backupCancellations.length +
        backupAdditions.length +
        backupServiceOverrides.length +
        backupHorizons.length;
      let actionCount =
        orderedVehicles.length +
        orderedVehicles.filter(
          (vehicle) => !existingIds.has(vehicle.id) && !vehicle.isActive,
        ).length +
        scheduleEntryCount;
      const keptVehicleScheduleIds = new Set<string>();
      const overwrittenVehicleScheduleIds = new Set<string>();
      let keptVehicleScheduleCount = 0;
      let keptRescheduleConflictCount = 0;
      if (
        !window.confirm(
          `백업의 차량 ${backupVehicles.length}대와 세차 일정 정보 ${scheduleEntryCount}건을 병합합니다.\n새 차량 ${createCount}대 추가, 같은 ID 차량 ${updateCount}대 갱신. 백업에 없는 차량과 일정 정보는 유지됩니다. 계속할까요?`,
        )
      ) {
        return;
      }

      async function applyBackupAction(
        label: string,
        action: () => Promise<unknown>,
      ) {
        currentBackupAction = label;
        setBackupNotice(`${label} (${progressCount + 1}/${actionCount})`);
        setBackupNoticeType("success");
        await action();
        progressCount += 1;
        appliedCount += 1;
        currentBackupAction = "";
      }

      async function resolveBackupScheduleConflict(
        conflict: NonNullable<typeof backupScheduleConflict>,
      ) {
        actionCount += 1;
        setBackupScheduleConflict(conflict);
        const resolution = await new Promise<"overwrite" | "keep">(
          (resolve) => {
            backupScheduleConflictResolverRef.current = resolve;
          },
        );
        backupScheduleConflictResolverRef.current = null;
        if (resolution === "overwrite") {
          setIsOverwritingBackupSchedule(true);
          try {
            await applyBackupAction(
              "백업 일정으로 충돌 데이터 덮어쓰기",
              () => api.overwriteVehicleScheduleFromBackup(conflict.overwrite),
            );
          } finally {
            setIsOverwritingBackupSchedule(false);
          }
        } else {
          progressCount += 1;
        }
        setBackupScheduleConflict(null);
        return resolution;
      }

      for (const [index, vehicle] of orderedVehicles.entries()) {
        if (existingIds.has(vehicle.id)) {
          await applyBackupAction(
            `차량 정보 갱신 중 (${index + 1}/${orderedVehicles.length})`,
            () => api.updateVehicle(vehicle.id, vehicle),
          );
        } else {
          await applyBackupAction(
            `차량 정보 추가 중 (${index + 1}/${orderedVehicles.length})`,
            () => api.createVehicle(vehicle),
          );
          existingIds.add(vehicle.id);
          if (!vehicle.isActive) {
            await applyBackupAction(
              "차량 상태 복원 중",
              () => api.setVehicleActive(vehicle.id, false),
            );
          }
        }
      }

      const restoredState = await api.loadAppState();
      const currentHorizons = new Map(
        restoredState.vehicleScheduleHorizons.map((horizon) => [
          horizon.vehicleId,
          horizon,
        ]),
      );
      function createScheduleOverwrite(
        vehicle: Vehicle,
        scheduleHorizon: VehicleScheduleHorizon,
      ): VehicleScheduleBackupOverwrite {
        const vehicleId = vehicle.id;
        return {
          vehicle,
          scheduleHorizon,
          vehicleWashRecords: backupWashRecords.filter(
            (record) => record.vehicleId === vehicleId,
          ),
          vehiclePostponements: backupPostponements.filter(
            (record) => record.vehicleId === vehicleId,
          ),
          vehicleWashMemos: backupMemos.filter(
            (memo) => memo.vehicleId === vehicleId,
          ),
          vehicleWashReschedules: backupReschedules.filter(
            (reschedule) => reschedule.vehicleId === vehicleId,
          ),
          vehicleWashCancellations: backupCancellations.filter(
            (cancellation) => cancellation.vehicleId === vehicleId,
          ),
          vehicleWashAdditions: backupAdditions.filter(
            (addition) => addition.vehicleId === vehicleId,
          ),
          vehicleWashServiceOverrides: backupServiceOverrides.filter(
            (override) => override.vehicleId === vehicleId,
          ),
        };
      }
      for (const [index, horizon] of backupHorizons.entries()) {
        const backupVehicle = backupVehicles.find(
          (vehicle) => vehicle.id === horizon.vehicleId,
        );
        if (!backupVehicle) {
          throw new Error(
            `백업의 관리 주기 범위에 해당 차량 정보가 없습니다. 차량 ID: ${horizon.vehicleId}`,
          );
        }
        const currentHorizon = currentHorizons.get(horizon.vehicleId);
        if (!currentHorizon) {
          throw new Error(
            `${formatVehiclePlate(backupVehicle.plate)} 차량의 현재 관리 주기 범위를 찾을 수 없습니다. 차량 ID: ${horizon.vehicleId}`,
          );
        }
        const currentVehicle = currentVehiclesById.get(horizon.vehicleId);
        if (currentVehicle) {
          const comparisonThroughDate =
            currentHorizon.throughDate < horizon.throughDate
              ? currentHorizon.throughDate
              : horizon.throughDate;
          const backupScheduleDates = getVehicleScheduleDates(
            backupVehicle,
            comparisonThroughDate,
            backupReschedules,
            backupCancellations,
            backupAdditions,
          );
          const currentScheduleDates = getVehicleScheduleDates(
            currentVehicle,
            comparisonThroughDate,
            restoredState.vehicleWashReschedules,
            restoredState.vehicleWashCancellations,
            restoredState.vehicleWashAdditions,
          );
          const currentScheduleDateSet = new Set(currentScheduleDates);
          const backupScheduleDateSet = new Set(backupScheduleDates);
          const backupOnlyDates = backupScheduleDates.filter(
            (date) => !currentScheduleDateSet.has(date),
          );
          const currentOnlyDates = currentScheduleDates.filter(
            (date) => !backupScheduleDateSet.has(date),
          );
          if (backupOnlyDates.length || currentOnlyDates.length) {
            const resolution = await resolveBackupScheduleConflict({
              vehicle: backupVehicle,
              overwrite: createScheduleOverwrite(backupVehicle, horizon),
              backupOnlyDates,
              currentOnlyDates,
              sharedDateCount: backupScheduleDates.length - backupOnlyDates.length,
            });
            if (resolution === "overwrite") {
              overwrittenVehicleScheduleIds.add(horizon.vehicleId);
            } else {
              keptVehicleScheduleIds.add(horizon.vehicleId);
              keptVehicleScheduleCount += 1;
            }
            continue;
          }
        }
        if (currentHorizon.throughDate >= horizon.throughDate) continue;
        await applyBackupAction(
          `관리 주기 일정 복원 중 (${index + 1}/${backupHorizons.length}, 차량 ${formatVehiclePlate(backupVehicle.plate)})`,
          () =>
            api.setVehicleScheduleHorizon(
              horizon.vehicleId,
              horizon.throughDate,
            ),
        );
      }

      for (const [index, cancellation] of backupCancellations.entries()) {
        if (
          keptVehicleScheduleIds.has(cancellation.vehicleId) ||
          overwrittenVehicleScheduleIds.has(cancellation.vehicleId)
        ) {
          continue;
        }
        await applyBackupAction(
          `삭제 일정 복원 중 (${index + 1}/${backupCancellations.length})`,
          () =>
            api.cancelVehicleWashSchedule(
              cancellation.vehicleId,
              cancellation.scheduledDate,
              true,
            ),
        );
      }

      for (const [index, addition] of backupAdditions.entries()) {
        if (
          keptVehicleScheduleIds.has(addition.vehicleId) ||
          overwrittenVehicleScheduleIds.has(addition.vehicleId)
        ) {
          continue;
        }
        if (
          restoredState.vehicleWashAdditions.some(
            (item) =>
              item.vehicleId === addition.vehicleId &&
              item.date === addition.date,
          )
        ) {
          continue;
        }
        await applyBackupAction(
          `추가 일정 복원 중 (${index + 1}/${backupAdditions.length})`,
          () => api.addVehicleWashSchedule(addition.vehicleId, addition.date),
        );
      }

      for (const [index, reschedule] of backupReschedules.entries()) {
        if (
          keptVehicleScheduleIds.has(reschedule.vehicleId) ||
          overwrittenVehicleScheduleIds.has(reschedule.vehicleId)
        ) {
          continue;
        }
        const currentReschedule = restoredState.vehicleWashReschedules.find(
          (item) =>
            item.vehicleId === reschedule.vehicleId &&
            item.scheduledDate === reschedule.scheduledDate,
        );
        if (
          currentReschedule?.rescheduledDate === reschedule.rescheduledDate
        ) {
          continue;
        }
        const actionLabel =
          `변경 일정 복원 중 (${index + 1}/${backupReschedules.length})`;
        const currentVehicle = restoredState.vehicles.find(
          (vehicle) => vehicle.id === reschedule.vehicleId,
        );
        const backupVehicle = backupVehicles.find(
          (vehicle) => vehicle.id === reschedule.vehicleId,
        );
        const backupHorizon = backupHorizons.find(
          (horizon) => horizon.vehicleId === reschedule.vehicleId,
        );
        const currentHorizon = currentHorizons.get(reschedule.vehicleId);
        const previousDate =
          currentReschedule?.rescheduledDate ?? reschedule.scheduledDate;
        if (
          currentVehicle &&
          backupVehicle &&
          backupHorizon &&
          reschedule.rescheduledDate !== reschedule.scheduledDate &&
          reschedule.rescheduledDate !== previousDate
        ) {
          const vehicleReschedules =
            restoredState.vehicleWashReschedules.filter(
              (item) => item.vehicleId === reschedule.vehicleId,
            );
          const otherReschedules = vehicleReschedules.filter(
            (item) => item.scheduledDate !== reschedule.scheduledDate,
          );
          const effectiveCancellations = [
            ...restoredState.vehicleWashCancellations,
            ...backupCancellations,
          ].filter((item) => item.vehicleId === reschedule.vehicleId);
          const effectiveAdditions = [
            ...restoredState.vehicleWashAdditions,
            ...backupAdditions,
          ].filter((item) => item.vehicleId === reschedule.vehicleId);
          const conflictingReschedule = otherReschedules.find(
            (item) =>
              item.rescheduledDate === reschedule.rescheduledDate &&
              !effectiveCancellations.some(
                (cancellation) =>
                  cancellation.scheduledDate === item.scheduledDate,
              ),
          );
          const conflictingAddition = effectiveAdditions.some(
            (addition) => addition.date === reschedule.rescheduledDate,
          );
          let throughDate =
            currentHorizon &&
            currentHorizon.throughDate > backupHorizon.throughDate
              ? currentHorizon.throughDate
              : backupHorizon.throughDate;
          if (reschedule.rescheduledDate > throughDate) {
            throughDate = reschedule.rescheduledDate;
          }
          const sourceScheduleDateExists =
            reschedule.scheduledDate <= throughDate &&
            getVehicleScheduleDates(
              currentVehicle,
              throughDate,
              [],
              effectiveCancellations,
              effectiveAdditions,
            ).includes(reschedule.scheduledDate);
          const sourceIsRestorable =
            currentReschedule !== undefined ||
            effectiveCancellations.some(
              (cancellation) =>
                cancellation.scheduledDate === reschedule.scheduledDate,
            ) ||
            effectiveAdditions.some(
              (addition) => addition.date === reschedule.scheduledDate,
            ) ||
            sourceScheduleDateExists;
          const conflictingScheduleDate =
            reschedule.rescheduledDate <= throughDate &&
            getVehicleScheduleDates(
              currentVehicle,
              throughDate,
              otherReschedules,
              effectiveCancellations,
              effectiveAdditions,
            ).includes(reschedule.rescheduledDate);
          if (
            currentVehicle.isActive &&
            sourceIsRestorable &&
            (conflictingReschedule ||
              (conflictingAddition &&
                !effectiveCancellations.some(
                  (cancellation) =>
                    cancellation.scheduledDate === reschedule.rescheduledDate,
                )) ||
              conflictingScheduleDate)
          ) {
            const originalCurrentVehicle =
              currentVehiclesById.get(reschedule.vehicleId) ?? currentVehicle;
            const currentActualScheduleDates = getVehicleScheduleDates(
              originalCurrentVehicle,
              throughDate,
              restoredState.vehicleWashReschedules,
              restoredState.vehicleWashCancellations,
              restoredState.vehicleWashAdditions,
            );
            const backupActualScheduleDates = getVehicleScheduleDates(
              backupVehicle,
              throughDate,
              backupReschedules,
              backupCancellations,
              backupAdditions,
            );
            if (
              currentActualScheduleDates.length ===
                backupActualScheduleDates.length &&
              currentActualScheduleDates.every(
                (date, dateIndex) =>
                  date === backupActualScheduleDates[dateIndex],
              )
            ) {
              continue;
            }
            const currentDescription = conflictingReschedule
              ? `변경 일정 ${conflictingReschedule.scheduledDate} → ${conflictingReschedule.rescheduledDate}`
              : conflictingAddition
                ? `추가 일정 ${reschedule.rescheduledDate}`
                : `정기 일정 ${reschedule.rescheduledDate}`;
            const resolution = await resolveBackupScheduleConflict({
              vehicle: backupVehicle,
              overwrite: createScheduleOverwrite(backupVehicle, backupHorizon),
              backupOnlyDates: [],
              currentOnlyDates: [],
              sharedDateCount: 0,
              rescheduleConflict: {
                backupReschedule: reschedule,
                currentDescription,
              },
            });
            if (resolution === "overwrite") {
              overwrittenVehicleScheduleIds.add(reschedule.vehicleId);
            } else {
              keptRescheduleConflictCount += 1;
            }
            continue;
          }
        }
        try {
          await applyBackupAction(
            actionLabel,
            () =>
              api.setVehicleWashReschedule(
                reschedule.vehicleId,
                reschedule.scheduledDate,
                reschedule.rescheduledDate,
              ),
          );
        } catch (error) {
          if (
            !(error instanceof Error) ||
            !error.message.includes("과 충돌합니다. 변경 요청:")
          ) {
            throw error;
          }
          const conflictVehicle = backupVehicle ?? currentVehicle;
          const conflictHorizon = backupHorizon ?? currentHorizon;
          if (!conflictVehicle || !conflictHorizon) {
            throw error;
          }
          currentBackupAction = "";
          const resolution = await resolveBackupScheduleConflict({
            vehicle: conflictVehicle,
            overwrite: createScheduleOverwrite(
              conflictVehicle,
              conflictHorizon,
            ),
            backupOnlyDates: [],
            currentOnlyDates: [],
            sharedDateCount: 0,
            rescheduleConflict: {
              backupReschedule: reschedule,
              currentDescription: error.message,
            },
          });
          if (resolution === "overwrite") {
            overwrittenVehicleScheduleIds.add(reschedule.vehicleId);
          } else {
            keptRescheduleConflictCount += 1;
          }
        }
      }
      for (const [index, record] of backupWashRecords.entries()) {
        if (
          keptVehicleScheduleIds.has(record.vehicleId) ||
          overwrittenVehicleScheduleIds.has(record.vehicleId)
        ) {
          continue;
        }
        await applyBackupAction(
          `완료 기록 복원 중 (${index + 1}/${backupWashRecords.length})`,
          () =>
            api.setVehicleWashStatus(
              record.vehicleId,
              record.date,
              "completed",
            ),
        );
      }
      for (const [index, record] of backupPostponements.entries()) {
        if (
          keptVehicleScheduleIds.has(record.vehicleId) ||
          overwrittenVehicleScheduleIds.has(record.vehicleId)
        ) {
          continue;
        }
        await applyBackupAction(
          `연기 상태 복원 중 (${index + 1}/${backupPostponements.length})`,
          () =>
            api.setVehicleWashStatus(
              record.vehicleId,
              record.date,
              record.status,
            ),
        );
      }
      for (const [index, memo] of backupMemos.entries()) {
        if (
          keptVehicleScheduleIds.has(memo.vehicleId) ||
          overwrittenVehicleScheduleIds.has(memo.vehicleId)
        ) {
          continue;
        }
        await applyBackupAction(
          `특이 사항 복원 중 (${index + 1}/${backupMemos.length})`,
          () =>
            api.setVehicleWashSpecialNote(
              memo.vehicleId,
              memo.date,
              memo.specialNote,
            ),
        );
      }
      for (const [index, override] of backupServiceOverrides.entries()) {
        if (
          keptVehicleScheduleIds.has(override.vehicleId) ||
          overwrittenVehicleScheduleIds.has(override.vehicleId)
        ) {
          continue;
        }
        const currentOverride = restoredState.vehicleWashServiceOverrides.find(
          (item) =>
            item.vehicleId === override.vehicleId && item.date === override.date,
        );
        if (currentOverride?.service === override.service) continue;
        await applyBackupAction(
          `날짜별 세차 종류 복원 중 (${index + 1}/${backupServiceOverrides.length})`,
          () =>
            api.setVehicleWashServiceOverride(
              override.vehicleId,
              override.date,
              override.service,
            ),
        );
      }

      await refreshData();
      const keptConflictNotice =
        keptVehicleScheduleCount || keptRescheduleConflictCount
          ? ` 기존 일정 유지: 차량 ${keptVehicleScheduleCount}대, 변경 충돌 ${keptRescheduleConflictCount}건.`
          : "";
      setBackupNotice(
        `백업을 적용했습니다. 차량 ${createCount}대 추가, ${updateCount}대 갱신, 세차 일정 정보 ${scheduleEntryCount}건 병합했습니다.${keptConflictNotice}`,
      );
      setBackupNoticeType("success");
    } catch (error) {
      backupScheduleConflictResolverRef.current = null;
      setBackupScheduleConflict(null);
      if (appliedCount > 0) {
        await refreshData();
      }
      const failureMessage = `${currentBackupAction ? `${currentBackupAction} 실패: ` : ""}${errorMessage(error, "백업을 적용하지 못했습니다.")}`;
      setBackupNotice(
        appliedCount > 0
          ? `${appliedCount}개 항목 적용 후 중단되었습니다. ${failureMessage}`
          : failureMessage,
      );
      setBackupNoticeType("error");
    } finally {
      setIsImportingBackup(false);
      setIsOverwritingBackupSchedule(false);
    }
  }

  function handleOverwriteBackupSchedule() {
    if (!backupScheduleConflict || isOverwritingBackupSchedule) return;
    const plate = formatVehiclePlate(backupScheduleConflict.vehicle.plate);
    if (
      !window.confirm(
        `${plate} 차량의 세차 일정 설정과 기록을 백업 데이터로 덮어쓸까요?\n이 차량의 현재 일정 중 백업에 없는 항목은 삭제됩니다. 차량번호, 결제, 비용 정보는 변경되지 않습니다.`,
      )
    ) {
      return;
    }
    backupScheduleConflictResolverRef.current?.("overwrite");
  }

  function handleKeepCurrentBackupSchedule() {
    if (!backupScheduleConflict || isOverwritingBackupSchedule) return;
    backupScheduleConflictResolverRef.current?.("keep");
  }

  useEffect(() => {
    void refreshData();
  }, []);

  const selectedBundleVehicles = useMemo(() => {
    if (editingVehicleId) {
      const currentVehicle = vehicles.find(
        (vehicle) => vehicle.id === editingVehicleId,
      );
      const selectedPayerVehicle = vehicles.find(
        (vehicle) => vehicle.id === form.payerVehicleId,
      );
      if (selectedPayerVehicle) {
        return selectedPayerVehicle.billingGroupId
          ? vehicles.filter(
              (vehicle) =>
                vehicle.billingGroupId ===
                  selectedPayerVehicle.billingGroupId &&
                vehicle.id !== currentVehicle?.id,
            )
          : [selectedPayerVehicle];
      }
      if (currentVehicle?.payerVehicleId) return [];
      return currentVehicle?.billingGroupId
        ? vehicles.filter(
            (vehicle) =>
              vehicle.billingGroupId === currentVehicle.billingGroupId &&
              vehicle.id !== currentVehicle.id,
          )
        : [];
    }
    const linkedVehicle = vehicles.find(
      (vehicle) => vehicle.id === form.payerVehicleId,
    );
    if (!linkedVehicle) return [];
    return linkedVehicle.billingGroupId
      ? vehicles.filter(
          (vehicle) =>
            vehicle.billingGroupId === linkedVehicle.billingGroupId,
        )
      : [linkedVehicle];
  }, [editingVehicleId, form.payerVehicleId, vehicles]);
  const bundleRecurringVehicles = selectedBundleVehicles.filter(
    (vehicle) => vehicle.isRandomSchedule !== true,
  );
  const includeCurrentVehicleInBundleTotal =
    selectedBundleVehicles.length === 0 || !form.isRandomSchedule;
  const estimatedBundleCosts = {
    external: bundleRecurringVehicles.reduce(
      (total, vehicle) => total + vehicle.externalCost,
      includeCurrentVehicleInBundleTotal
        ? costInputNumber(form.externalCost)
        : 0,
    ),
    interior: bundleRecurringVehicles.reduce(
      (total, vehicle) => total + vehicle.interiorCost,
      includeCurrentVehicleInBundleTotal
        ? costInputNumber(form.interiorCost)
        : 0,
    ),
    discount: bundleRecurringVehicles.reduce(
      (total, vehicle) => total + vehicle.discountCost,
      includeCurrentVehicleInBundleTotal
        ? costInputNumber(form.discountCost)
        : 0,
    ),
  };
  const estimatedVehicleNetCost =
    costInputNumber(form.externalCost) +
    costInputNumber(form.interiorCost) -
    costInputNumber(form.discountCost);
  const estimatedVehiclePeriodNetCost =
    estimatedVehicleNetCost *
    managementPeriodCostMultiplier(
      form.managementPeriod,
      form.isRandomSchedule,
    );
  const estimatedBundleNetCost =
    (includeCurrentVehicleInBundleTotal ? estimatedVehiclePeriodNetCost : 0) +
    bundleRecurringVehicles.reduce(
      (total, vehicle) => total + vehicleNetCost(vehicle),
      0,
    );
  const estimatedVehicleVat = form.vatApplicable
    ? Math.round(estimatedVehiclePeriodNetCost / 10)
    : 0;
  const separatelyChargedRandomVehicles = [
    ...selectedBundleVehicles
      .filter((vehicle) => vehicle.isRandomSchedule === true)
      .map((vehicle) => ({
        id: vehicle.id,
        plate: formatVehiclePlate(vehicle.plate),
        total: vehicleTotalCost(vehicle),
      })),
    ...(form.isRandomSchedule && selectedBundleVehicles.length > 0
      ? [
          {
            id: "current",
            plate: formatVehiclePlate(form.plate) || "현재 차량",
            total: estimatedVehiclePeriodNetCost + estimatedVehicleVat,
          },
        ]
      : []),
  ];
  const estimatedBundleVat = bundleRecurringVehicles.reduce(
    (total, vehicle) => total + vehicleVatCost(vehicle),
    includeCurrentVehicleInBundleTotal ? estimatedVehicleVat : 0,
  );
  const estimatedBundleVehicleCount =
    bundleRecurringVehicles.length +
    (includeCurrentVehicleInBundleTotal ? 1 : 0);
  const estimatedBundleTotal = estimatedBundleNetCost + estimatedBundleVat;

  const pendingBundleVehicles = useMemo(() => {
    const linkedVehicle = vehicles.find(
      (vehicle) =>
        vehicle.id === pendingVehicleRegistration?.linkedVehicleId,
    );
    if (!linkedVehicle) return [];
    return linkedVehicle.billingGroupId
      ? vehicles.filter(
          (vehicle) =>
            vehicle.billingGroupId === linkedVehicle.billingGroupId,
        )
      : [linkedVehicle];
  }, [pendingVehicleRegistration?.linkedVehicleId, vehicles]);

  const nextWash = useMemo(() => {
    if (
      form.washFrequency === "monthly" &&
      form.startDate &&
      typeof form.monthlyDay === "number"
    ) {
      const today = localDateString(new Date());
      let nextDate = adjustMonthlyWashDate(
        dateAtDayOfMonth(today, form.monthlyDay),
      );
      if (nextDate <= today) {
        nextDate = adjustMonthlyWashDate(
          dateAtDayOfMonth(shiftDateByMonths(today, 1), form.monthlyDay),
        );
      }
      const firstDate = adjustMonthlyWashDate(
        dateAtDayOfMonth(form.startDate, form.monthlyDay),
      );
      if (nextDate < firstDate) nextDate = firstDate;
      const [year, month, day] = nextDate.split("-").map(Number);
      return new Date(year, month - 1, day);
    }
    if (!form.weekdays.length) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const candidates = form.weekdays
      .map((weekday) => {
        const weekdayIndex = WEEKDAYS.findIndex((day) => day.short === weekday);
        const targetDay = (weekdayIndex + 1) % 7;
        const daysAhead = (targetDay - today.getDay() + 7) % 7;
        const candidate = new Date(today);
        candidate.setDate(today.getDate() + (daysAhead === 0 ? 7 : daysAhead));
        return candidate;
      })
      .sort((a, b) => a.getTime() - b.getTime())[0];
    return candidates ?? null;
  }, [form.monthlyDay, form.startDate, form.washFrequency, form.weekdays]);

  function toggleWeekday(day: string) {
    setForm((current) => ({
      ...current,
      weekdays: current.weekdays.includes(day)
        ? current.weekdays.filter((item) => item !== day)
        : sortWeekdaysSundayFirst([...current.weekdays, day]),
    }));
  }

  function toggleVehicleApartment(apartmentName: ApartmentName) {
    setSelectedVehicleApartments((current) =>
      current.includes(apartmentName)
        ? current.filter((name) => name !== apartmentName)
        : [...current, apartmentName],
    );
  }

  function toggleAllVehicleApartments() {
    setSelectedVehicleApartments((current) =>
      current.length === APARTMENTS.length
        ? []
        : APARTMENTS.map((apartment) => apartment.value),
    );
  }

  function showRegistrationValidationError(message: string) {
    setNotice(message);
    setNoticeType("error");
    setRegistrationValidationError(message);
  }

  function beginVehicleEdit(vehicle: Vehicle) {
    setForm({
      isActive: vehicle.isActive,
      apartmentName: vehicle.apartmentName,
      ownerPhone: normalizePhoneNumber(vehicle.ownerPhone),
      payerVehicleId: vehicle.payerVehicleId ?? "",
      apartmentBuilding: vehicle.apartmentBuilding,
      parkingFloor: vehicle.parkingFloor,
      plate: vehicle.plate,
      model: vehicle.model,
      vehicleSize: vehicle.vehicleSize ?? "",
      color: vehicle.color,
      externalCost: String(vehicle.externalCost),
      interiorCost: String(vehicle.interiorCost),
      discountCost: String(vehicle.discountCost),
      vatApplicable: vehicle.vatApplicable,
      paymentMethod: vehicle.paymentMethod ?? "",
      billingTiming: vehicle.billingTiming ?? "",
      payerNames: vehicle.payerNames.join("\n"),
      taxInvoiceRequired: vehicle.taxInvoiceRequired,
      businessRegistrationNumber: vehicle.businessRegistrationNumber.replace(
        /\D/g,
        "",
      ),
      taxInvoiceEmail: vehicle.taxInvoiceEmail,
      managementPeriod: vehicle.managementPeriod,
      washFrequency: vehicle.washFrequency,
      isRandomSchedule: vehicle.isRandomSchedule === true,
      weekdays: [...vehicle.weekdays],
      monthlyDay:
        vehicle.monthlyDay ??
        (vehicle.washFrequency === "monthly"
          ? Number(vehicle.startDate.slice(8, 10))
          : ""),
      startDate: vehicle.startDate,
      service: vehicle.service,
      interiorWashesPerPeriod: vehicle.interiorWashesPerPeriod ?? "",
      note: vehicle.note,
    });
    setPayerVehicleSearch("");
    setEditingVehicleId(vehicle.id);
    setRegistrationValidationError("");
    setNotice("");
    setIsCreatingVehicle(true);
  }

  function openVehicleEditor(vehicle: Vehicle) {
    setActiveView("vehicles");
    setMobileMenuOpen(false);
    beginVehicleEdit(vehicle);
  }

  async function handleDeleteVehicle(vehicle: Vehicle) {
    if (vehicles.some((item) => item.payerVehicleId === vehicle.id)) {
      setNotice(
        "묶음 차량이 연결된 결제 차량은 삭제할 수 없습니다. 먼저 묶음을 해제해 주세요.",
      );
      setNoticeType("error");
      return;
    }
    if (
      !window.confirm(
        `${formatVehiclePlate(vehicle.plate)} 차량을 삭제할까요? 해당 차량의 세차 상태 기록도 함께 삭제됩니다.`,
      )
    ) {
      return;
    }

    setDeletingVehicleId(vehicle.id);
    try {
      await api.deleteVehicle(vehicle.id);
      setVehicles((current) => {
        const remainingVehicles = current.filter(
          (item) => item.id !== vehicle.id,
        );
        const remainingBundleVehicles = vehicle.billingGroupId
          ? remainingVehicles.filter(
              (item) => item.billingGroupId === vehicle.billingGroupId,
            )
          : [];
        return vehicle.billingGroupId && remainingBundleVehicles.length === 1
          ? remainingVehicles.map((item) =>
              item.billingGroupId === vehicle.billingGroupId
                ? { ...item, billingGroupId: null }
                : item,
            )
          : remainingVehicles;
      });
      setVehicleWashRecords((current) =>
        current.filter((record) => record.vehicleId !== vehicle.id),
      );
      setVehiclePostponements((current) =>
        current.filter((record) => record.vehicleId !== vehicle.id),
      );
      setNotice(
        `${formatVehiclePlate(vehicle.plate)} 차량과 세차 상태 기록을 삭제했습니다.`,
      );
      setNoticeType("success");
    } catch (error) {
      setNotice(errorMessage(error, "차량을 삭제하지 못했습니다."));
      setNoticeType("error");
    } finally {
      setDeletingVehicleId(null);
    }
  }

  function returnToVehicleList() {
    setForm(initialForm);
    setSelectedVehicleApartments(
      APARTMENTS.map((apartment) => apartment.value),
    );
    setVehicleSearch("");
    setVehiclePaymentMethodFilter("");
    setVehicleBillingTimingFilter("");
    setVehicleManagementPeriodFilter("");
    setVehicleWashFrequencyFilter("");
    setVehicleServiceFilter("");
    setVehicleStatusFilter("");
    setDismissedVehicleSearchFallback("");
    setPayerVehicleSearch("");
    setEditingVehicleId(null);
    setPendingVehicleRegistration(null);
    setRegistrationError("");
    setRegistrationValidationError("");
    setNotice("");
    setIsCreatingVehicle(false);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const externalCost = costInputNumber(form.externalCost);
    const interiorCost = costInputNumber(form.interiorCost);
    const discountCost = costInputNumber(form.discountCost);
    const managementPeriod = form.isRandomSchedule
      ? "fourWeeks"
      : form.managementPeriod;
    const washFrequency = form.isRandomSchedule
      ? "weekly"
      : form.washFrequency;
    const vehicleSize = form.vehicleSize;
    const existingVehicle = editingVehicleId
      ? vehicles.find((vehicle) => vehicle.id === editingVehicleId)
      : null;
    const selectedPayerVehicle = vehicles.find(
      (vehicle) => vehicle.id === form.payerVehicleId,
    );
    if (editingVehicleId && !existingVehicle) {
      showRegistrationValidationError("수정할 차량 정보를 찾을 수 없습니다.");
      return;
    }
    const selectedApartment = APARTMENTS.find(
      (apartment) => apartment.value === form.apartmentName,
    );
    const apartmentBuilding = form.apartmentBuilding.trim();
    const apartmentBuildingNumber = /^\d+$/.test(apartmentBuilding)
      ? Number(apartmentBuilding)
      : Number.NaN;
    if (!selectedApartment) {
      showRegistrationValidationError("아파트를 목록에서 선택해 주세요.");
      return;
    }
    if (!form.plate.trim()) {
      showRegistrationValidationError("차량 번호를 입력해 주세요.");
      return;
    }
    if (!form.model.trim()) {
      showRegistrationValidationError("차량 모델을 입력해 주세요.");
      return;
    }
    if (!isVehicleSize(vehicleSize)) {
      showRegistrationValidationError("차량 크기를 선택해 주세요.");
      return;
    }
    if (
      !Number.isInteger(apartmentBuildingNumber) ||
      apartmentBuildingNumber < selectedApartment.firstBuilding ||
      apartmentBuildingNumber > selectedApartment.lastBuilding
    ) {
      showRegistrationValidationError(
        `${selectedApartment.value} 동 범위는 ${apartmentRange(selectedApartment.value)}입니다.`,
      );
      return;
    }
    if (form.payerVehicleId && !selectedPayerVehicle) {
      showRegistrationValidationError("선택한 결제 차량을 찾을 수 없습니다.");
      return;
    }
    const bundleLocationVehicles = selectedPayerVehicle
      ? [selectedPayerVehicle]
      : existingVehicle?.payerVehicleId === null
        ? vehicles.filter(
            (vehicle) => vehicle.payerVehicleId === existingVehicle.id,
          )
        : [];
    if (
      bundleLocationVehicles.some(
        (vehicle) =>
          vehicle.apartmentName !== form.apartmentName.trim() ||
          vehicle.apartmentBuilding !== apartmentBuilding,
      )
    ) {
      showRegistrationValidationError(
        "묶음 차량은 같은 아파트의 같은 동으로 등록해야 합니다.",
      );
      return;
    }
    const normalizedOwnerPhone = normalizePhoneNumber(form.ownerPhone);
    const normalizedPayerPhone = selectedPayerVehicle
      ? normalizePhoneNumber(
          selectedPayerVehicle.payerPhone || selectedPayerVehicle.ownerPhone,
        )
      : normalizedOwnerPhone;
    if (!selectedPayerVehicle && !isMobilePhoneNumber(normalizedOwnerPhone)) {
      showRegistrationValidationError(
        "차주 연락처를 010-0000-0000 형식으로 입력해 주세요.",
      );
      return;
    }
    if (!isMobilePhoneNumber(normalizedPayerPhone)) {
      showRegistrationValidationError(
        "선택한 결제 차량에 유효한 연락처가 저장되어 있지 않습니다.",
      );
      return;
    }
    if (
      !form.isRandomSchedule &&
      washFrequency !== "monthly" &&
      !form.weekdays.length
    ) {
      showRegistrationValidationError("세차 요일을 하나 이상 선택해 주세요.");
      return;
    }
    if (
      !form.isRandomSchedule &&
      washFrequency === "monthly" &&
      (typeof form.monthlyDay !== "number" ||
        !Number.isInteger(form.monthlyDay) ||
        form.monthlyDay < 1 ||
        form.monthlyDay > 31)
    ) {
      showRegistrationValidationError("매월 세차 날짜를 선택해 주세요.");
      return;
    }
    if (!form.startDate) {
      showRegistrationValidationError("첫 세차 예정일을 선택해 주세요.");
      return;
    }
    if (!isManagementPeriod(managementPeriod)) {
      showRegistrationValidationError("관리 주기를 선택해 주세요.");
      return;
    }
    if (!isWashFrequency(washFrequency)) {
      showRegistrationValidationError("세차 주기를 선택해 주세요.");
      return;
    }
    if (!isService(form.service)) {
      showRegistrationValidationError("정기 세차 종류를 선택해 주세요.");
      return;
    }
    if (
      form.service === "inside-out" &&
      !form.isRandomSchedule &&
      !isInteriorWashesPerPeriod(form.interiorWashesPerPeriod)
    ) {
      showRegistrationValidationError(
        "관리 주기당 내부 세차 횟수를 선택해 주세요.",
      );
      return;
    }
    if (
      (form.service === "inside-out" || form.service === "interior") &&
      interiorCost <= 0
    ) {
      showRegistrationValidationError(
        "내부 세차가 포함된 경우 내부 세차 비용을 입력해 주세요.",
      );
      return;
    }
    if (
      !Number.isSafeInteger(externalCost) ||
      externalCost < 0 ||
      !Number.isSafeInteger(interiorCost) ||
      interiorCost < 0 ||
      !Number.isSafeInteger(discountCost) ||
      discountCost < 0 ||
      discountCost > externalCost + interiorCost
    ) {
      showRegistrationValidationError(
        "세차 비용은 0원 이상의 정수로 입력하고 할인비용은 비용 합계를 넘지 않게 해주세요.",
      );
      return;
    }
    if (!selectedPayerVehicle && !isPaymentMethod(form.paymentMethod)) {
      showRegistrationValidationError("결제 수단을 선택해 주세요.");
      return;
    }
    if (!selectedPayerVehicle && !isBillingTiming(form.billingTiming)) {
      showRegistrationValidationError("선불 또는 후불을 선택해 주세요.");
      return;
    }
    if (
      !selectedPayerVehicle &&
      form.billingTiming === "automatic_debit" &&
      form.isRandomSchedule
    ) {
      showRegistrationValidationError(
        "랜덤 세차 차량은 관리 주기가 없어 자동이체를 사용할 수 없습니다.",
      );
      return;
    }
    if (
      !selectedPayerVehicle &&
      form.billingTiming === "automatic_debit" &&
      managementPeriod !== "monthly" &&
      managementPeriod !== "twoMonths"
    ) {
      showRegistrationValidationError(
        "자동이체는 월 단위 또는 2개월 단위 관리 주기만 선택할 수 있습니다.",
      );
      return;
    }
    const payerNames =
      !selectedPayerVehicle && form.paymentMethod === "transfer"
        ? parsePayerNamesInput(form.payerNames)
        : [];
    if (
      payerNames.length > 20 ||
      payerNames.some((name) => name.length > 80)
    ) {
      showRegistrationValidationError(
        "입금자명은 최대 20개까지 등록할 수 있으며, 각 이름은 80자 이하로 입력해 주세요.",
      );
      return;
    }
    if (
      !selectedPayerVehicle &&
      form.taxInvoiceRequired &&
      !/^\d{3}-?\d{2}-?\d{5}$/.test(form.businessRegistrationNumber.trim())
    ) {
      showRegistrationValidationError(
        "사업자등록번호를 올바르게 입력해 주세요.",
      );
      return;
    }
    if (
      !selectedPayerVehicle &&
      form.taxInvoiceRequired &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.taxInvoiceEmail.trim())
    ) {
      showRegistrationValidationError(
        "세금계산서를 받을 이메일 주소를 확인해 주세요.",
      );
      return;
    }
    if (
      existingVehicle &&
      vehiclePlateConflict &&
      !window.confirm(
        `${vehiclePlateConflictMessage(form.plate.trim(), vehiclePlateConflict)}\n계속 수정하시겠습니까?`,
      )
    ) {
      return;
    }

    const interiorWashesPerPeriod =
      !form.isRandomSchedule &&
      form.service === "inside-out" &&
      isInteriorWashesPerPeriod(form.interiorWashesPerPeriod)
        ? form.interiorWashesPerPeriod
        : null;
    const vehicle: Vehicle = {
      id: existingVehicle?.id ?? crypto.randomUUID(),
      isActive: existingVehicle ? form.isActive : true,
      billingGroupId: existingVehicle?.billingGroupId ?? null,
      apartmentName: form.apartmentName.trim(),
      ownerPhone: isMobilePhoneNumber(normalizedOwnerPhone)
        ? normalizedOwnerPhone
        : "",
      payerPhone: normalizedPayerPhone,
      payerVehicleId: form.payerVehicleId || null,
      apartmentBuilding,
      parkingFloor: form.parkingFloor,
      plate: form.plate,
      model: form.model,
      vehicleSize,
      color: form.color,
      externalCost,
      interiorCost,
      discountCost,
      vatApplicable: form.vatApplicable,
      paymentMethod: selectedPayerVehicle
        ? null
        : isPaymentMethod(form.paymentMethod)
          ? form.paymentMethod
          : null,
      billingTiming: selectedPayerVehicle
        ? null
        : isBillingTiming(form.billingTiming)
          ? form.billingTiming
          : null,
      payerNames,
      taxInvoiceRequired: selectedPayerVehicle
        ? false
        : form.taxInvoiceRequired,
      businessRegistrationNumber: form.taxInvoiceRequired &&
        !selectedPayerVehicle
        ? form.businessRegistrationNumber.trim()
        : "",
      taxInvoiceEmail: form.taxInvoiceRequired && !selectedPayerVehicle
        ? form.taxInvoiceEmail.trim()
        : "",
      managementPeriod,
      washFrequency,
      isRandomSchedule: form.isRandomSchedule,
      weekdays:
        form.isRandomSchedule || washFrequency === "monthly"
          ? []
          : form.weekdays,
      monthlyDay:
        !form.isRandomSchedule &&
        washFrequency === "monthly" &&
        typeof form.monthlyDay === "number"
          ? form.monthlyDay
          : null,
      startDate: form.startDate,
      service: form.service,
      interiorWashesPerPeriod,
      note: form.note,
      createdAt: existingVehicle?.createdAt ?? new Date().toISOString(),
    };
    setNotice("");
    setRegistrationValidationError("");
    setRegistrationError("");
    if (existingVehicle) {
      setIsSavingVehicle(true);
      try {
        const result = await api.updateVehicle(existingVehicle.id, vehicle);
        const savedVehicle = {
          ...vehicle,
          billingGroupId: result.billingGroupId,
        };
        setVehicles((current) =>
          current.map((item) =>
            item.id === savedVehicle.id ||
            item.id === savedVehicle.payerVehicleId
              ? { ...item, billingGroupId: result.billingGroupId }
              : item,
          ).map((item) =>
            item.id === savedVehicle.id ? savedVehicle : item,
          ),
        );
        setForm(initialForm);
        setPayerVehicleSearch("");
        setEditingVehicleId(null);
        setIsCreatingVehicle(false);
        setNotice(
          `${formatVehiclePlate(vehicle.plate)} 차량 정보가 수정되었습니다.`,
        );
        setNoticeType("success");
      } catch (error) {
        setNotice(errorMessage(error, "차량 정보를 수정하지 못했습니다."));
        setNoticeType("error");
      } finally {
        setIsSavingVehicle(false);
      }
      return;
    }
    setPendingVehicleRegistration({
      vehicle,
      linkedVehicleId: form.payerVehicleId || null,
      plateConflict: vehiclePlateConflict,
    });
  }

  async function handleConfirmVehicleRegistration() {
    if (!pendingVehicleRegistration) return;
    setIsSavingVehicle(true);
    setRegistrationError("");
    try {
      const vehicleToCreate = pendingVehicleRegistration.vehicle;
      const initialScheduleThroughDate = vehicleToCreate.isRandomSchedule
        ? null
        : getManagementPeriodEndDate(
            vehicleToCreate,
            vehicleToCreate.startDate,
          );
      if (
        !vehicleToCreate.isRandomSchedule &&
        !initialScheduleThroughDate
      ) {
        throw new Error("첫 관리 주기 종료일을 계산할 수 없습니다.");
      }
      const result = await api.createVehicle(
        vehicleToCreate,
      );
      const savedVehicle = {
        ...vehicleToCreate,
        billingGroupId: result.billingGroupId,
      };
      setVehicles((current) => [
        savedVehicle,
        ...current.map((vehicle) =>
          vehicle.id === pendingVehicleRegistration.linkedVehicleId &&
          result.billingGroupId
            ? { ...vehicle, billingGroupId: result.billingGroupId }
            : vehicle,
        ),
      ]);
      if (initialScheduleThroughDate) {
        setVehicleScheduleHorizons((current) => [
          ...current.filter(
            (horizon) => horizon.vehicleId !== savedVehicle.id,
          ),
          {
            vehicleId: savedVehicle.id,
            throughDate: initialScheduleThroughDate,
            updatedAt: savedVehicle.createdAt,
          },
        ]);
      }
      returnToVehicleList();
      window.scrollTo({ top: 0, behavior: "smooth" });
      setNotice(
        `${formatVehiclePlate(savedVehicle.plate)} 차량이 등록되었습니다.`,
      );
      setNoticeType("success");
    } catch (error) {
      setRegistrationError(
        errorMessage(error, "차량을 저장하지 못했습니다."),
      );
    } finally {
      setIsSavingVehicle(false);
    }
  }

  async function handleCreateEmployee(employee: Employee) {
    await api.createEmployee(employee);
    setEmployees((current) => [employee, ...current]);
  }

  async function handleSaveEmployeeRate(employee: Employee) {
    if (employee.payPerVehicle === null) {
      throw new Error("차량 1대당 급여를 입력해 주세요.");
    }
    await api.saveEmployeeRate(employee.id, employee.payPerVehicle);
    setEmployees((current) =>
      current.map((item) => (item.id === employee.id ? employee : item)),
    );
  }

  async function handleSaveWashLog(log: WashLog): Promise<WashLog> {
    const saved = await api.saveWashLog(log);
    setLogs((current) => {
      const existingIndex = current.findIndex(
        (item) =>
          item.employeeId === saved.employeeId &&
          item.apartmentName === saved.apartmentName &&
          item.date === saved.date,
      );
      return existingIndex < 0
        ? [saved, ...current]
        : current.map((item, index) =>
            index === existingIndex ? saved : item,
          );
    });
    return saved;
  }

  async function handleCancelVehicleWashSchedule(
    vehicleId: string,
    scheduledDate: string,
  ): Promise<VehicleWashCancellation> {
    const currentDate =
      vehicleWashReschedules.find(
        (item) =>
          item.vehicleId === vehicleId &&
          item.scheduledDate === scheduledDate,
      )?.rescheduledDate ?? scheduledDate;
    const saved = await api.cancelVehicleWashSchedule(
      vehicleId,
      scheduledDate,
    );
    setVehicleWashCancellations((current) => [
      saved,
      ...current.filter(
        (item) =>
          item.vehicleId !== vehicleId ||
          item.scheduledDate !== scheduledDate,
      ),
    ]);
    setVehicleWashReschedules((current) =>
      current.filter(
        (item) =>
          item.vehicleId !== vehicleId ||
          item.scheduledDate !== scheduledDate,
      ),
    );
    setVehicleWashRecords((current) =>
      current.filter(
        (item) =>
          item.vehicleId !== vehicleId ||
          (item.date !== scheduledDate && item.date !== currentDate),
      ),
    );
    setVehicleWashAdditions((current) =>
      current.filter(
        (item) =>
          item.vehicleId !== vehicleId ||
          item.date !== scheduledDate,
      ),
    );
    setVehiclePostponements((current) =>
      current.filter(
        (item) =>
          item.vehicleId !== vehicleId ||
          (item.date !== scheduledDate && item.date !== currentDate),
      ),
    );
    setVehicleWashMemos((current) =>
      current.filter(
        (item) =>
          item.vehicleId !== vehicleId ||
          (item.date !== scheduledDate && item.date !== currentDate),
      ),
    );
    setVehicleWashServiceOverrides((current) =>
      current.filter(
        (item) =>
          item.vehicleId !== vehicleId ||
          (item.date !== scheduledDate && item.date !== currentDate),
      ),
    );
    return saved;
  }

  async function handleSetVehicleWashServiceOverride(
    vehicleId: string,
    date: string,
    service: VehicleWashServiceOverride["service"],
  ): Promise<VehicleWashServiceOverride> {
    const saved = await api.setVehicleWashServiceOverride(
      vehicleId,
      date,
      service,
    );
    setVehicleWashServiceOverrides((current) => [
      saved,
      ...current.filter(
        (item) => item.vehicleId !== vehicleId || item.date !== date,
      ),
    ]);
    return saved;
  }

  async function handleSetVehicleWashStatus(
    vehicleId: string,
    date: string,
    status: VehicleWashStatus,
    memo?: string,
  ): Promise<VehicleWashStatusResult> {
    const saved = await api.setVehicleWashStatus(
      vehicleId,
      date,
      status,
      memo,
    );
    setVehicleWashRecords((current) => {
      const remaining = current.filter(
        (item) => item.vehicleId !== vehicleId || item.date !== date,
      );
      return saved.status === "completed"
        ? [
            {
              vehicleId: saved.vehicleId,
              date: saved.date,
              completedAt: saved.updatedAt,
            },
            ...remaining,
          ]
        : remaining;
    });
    setVehiclePostponements((current) => {
      const remaining = current.filter(
        (item) => item.vehicleId !== vehicleId || item.date !== date,
      );
      return saved.status === "postponed" ||
        saved.status === "postponed_completed"
        ? [
            {
              vehicleId: saved.vehicleId,
              date: saved.date,
              status: saved.status,
              updatedAt: saved.updatedAt,
            },
            ...remaining,
          ]
        : remaining;
    });
    if (
      (status === "postponed" || status === "postponed_completed") &&
      memo !== undefined
    ) {
      const normalizedMemo = memo.trim();
      setVehicleWashMemos((current) => {
        const remaining = current.filter(
          (item) => item.vehicleId !== vehicleId || item.date !== date,
        );
        return normalizedMemo
          ? [
              {
                vehicleId,
                date,
                memo: "",
                specialNote: normalizedMemo,
                updatedAt: saved.updatedAt,
              },
              ...remaining,
            ]
          : remaining;
      });
    }
    return saved;
  }

  async function handlePostponeVehicleWashSchedule(
    vehicleId: string,
    scheduledDate: string,
    rescheduledDate: string,
    status: VehiclePostponementStatus | null,
    memo: string,
  ) {
    const saved = await api.postponeVehicleWashSchedule(
      vehicleId,
      scheduledDate,
      rescheduledDate,
      status,
      memo,
    );
    setVehicleWashRecords((current) => [
      ...current.filter((item) => item.vehicleId !== vehicleId),
      ...saved.vehicleWashRecords,
    ]);
    setVehiclePostponements((current) => [
      ...current.filter((item) => item.vehicleId !== vehicleId),
      ...saved.vehiclePostponements,
    ]);
    setVehicleWashMemos((current) => [
      ...current.filter((item) => item.vehicleId !== vehicleId),
      ...saved.vehicleWashMemos,
    ]);
    setVehicleWashReschedules((current) => [
      ...current.filter((item) => item.vehicleId !== vehicleId),
      ...saved.vehicleWashReschedules,
    ]);
    setVehicleWashCancellations((current) => [
      ...current.filter((item) => item.vehicleId !== vehicleId),
      ...saved.vehicleWashCancellations,
    ]);
    setVehicleWashServiceOverrides((current) => [
      ...current.filter((item) => item.vehicleId !== vehicleId),
      ...saved.vehicleWashServiceOverrides,
    ]);
  }

  async function handleSetVehicleWashSpecialNote(
    vehicleId: string,
    date: string,
    specialNote: string,
  ): Promise<VehicleWashMemo> {
    const saved = await api.setVehicleWashSpecialNote(
      vehicleId,
      date,
      specialNote,
    );
    setVehicleWashMemos((current) => [
      ...(saved.memo || saved.specialNote ? [saved] : []),
      ...current.filter(
        (item) => item.vehicleId !== vehicleId || item.date !== date,
      ),
    ]);
    return saved;
  }

  async function handleSetVehicleWashReschedule(
    vehicleId: string,
    scheduledDate: string,
    rescheduledDate: string,
  ): Promise<VehicleWashReschedule> {
    const saved = await api.setVehicleWashReschedule(
      vehicleId,
      scheduledDate,
      rescheduledDate,
      true,
    );
    setVehicleWashReschedules((current) => [
      ...current.filter((item) => item.vehicleId !== vehicleId),
      ...saved.vehicleWashReschedules,
    ]);
    setVehicles((current) =>
      current.map((vehicle) =>
        vehicle.id === vehicleId
          ? { ...vehicle, startDate: saved.vehicleStartDate }
          : vehicle,
      ),
    );
    setVehicleWashCancellations((current) =>
      current.filter(
        (item) =>
          item.vehicleId !== vehicleId ||
          item.scheduledDate !== scheduledDate,
      ),
    );
    setVehicleWashRecords((current) => [
      ...current.filter((item) => item.vehicleId !== vehicleId),
      ...saved.vehicleWashRecords,
    ]);
    setVehiclePostponements((current) => [
      ...current.filter((item) => item.vehicleId !== vehicleId),
      ...saved.vehiclePostponements,
    ]);
    setVehicleWashMemos((current) => [
      ...current.filter((item) => item.vehicleId !== vehicleId),
      ...saved.vehicleWashMemos,
    ]);
    setVehicleWashServiceOverrides((current) => [
      ...current.filter((item) => item.vehicleId !== vehicleId),
      ...saved.vehicleWashServiceOverrides,
    ]);
    return saved.reschedule;
  }

  async function handleAddVehicleWashSchedule(
    vehicleId: string,
    date: string,
  ): Promise<VehicleWashAddition> {
    const saved = await api.addVehicleWashSchedule(vehicleId, date);
    setVehicleWashAdditions((current) => [
      saved,
      ...current.filter(
        (item) =>
          item.vehicleId !== vehicleId ||
          item.date !== date,
      ),
    ]);
    setVehicleWashCancellations((current) =>
      current.filter(
        (item) =>
          item.vehicleId !== vehicleId ||
          item.scheduledDate !== date,
      ),
    );
    return saved;
  }

  async function handleExtendVehicleSchedulePeriod(
    vehicleId: string,
  ): Promise<VehicleScheduleHorizon> {
    const {
      horizon: saved,
      vehicleWashCancellations: savedCancellations,
      vehicleWashReschedules: savedReschedules,
    } = await api.extendVehicleSchedulePeriod(vehicleId);
    setVehicleScheduleHorizons((current) => [
      ...current.filter((item) => item.vehicleId !== vehicleId),
      saved,
    ]);
    setVehicleWashCancellations((current) => [
      ...current.filter((item) => item.vehicleId !== vehicleId),
      ...savedCancellations,
    ]);
    setVehicleWashReschedules((current) => [
      ...current.filter((item) => item.vehicleId !== vehicleId),
      ...savedReschedules,
    ]);
    return saved;
  }

  async function handleSavePayment(payment: PayrollPayment) {
    await api.savePayrollPayment(payment);
    setPayments((current) => [
      ...current.filter(
        (item) =>
          item.employeeId !== payment.employeeId ||
          item.month !== payment.month,
      ),
      payment,
    ]);
  }

  async function handleDeletePayment(employeeId: string, month: string) {
    await api.deletePayrollPayment(employeeId, month);
    setPayments((current) =>
      current.filter(
        (item) => item.employeeId !== employeeId || item.month !== month,
      ),
    );
  }

  const navigation = [
    { label: "대시보드", icon: "grid" as const },
    {
      label: "세차 일정",
      icon: "calendar" as const,
      view: "schedule" as const,
    },
    { label: "차량 관리", icon: "car" as const, view: "vehicles" as const },
    { label: "백업", icon: "archive" as const, view: "backup" as const },
    { label: "직원 급여", icon: "users" as const, view: "payroll" as const },
    { label: "정산 관리", icon: "credit" as const },
  ];

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? "sidebar-open" : ""}`}>
        <a className="brand" href="#" aria-label="팬텀카워쉬 홈">
          <span className="brand-mark">
            <Icon name="logo" size={25} />
          </span>
          <span className="brand-name">팬텀카워쉬<span>.</span></span>
        </a>

        <div className="workspace-label">WORKSPACE</div>
        <button className="workspace-switcher" type="button">
          <span className="workspace-avatar">팬</span>
          <span className="workspace-copy">
            <strong>팬텀카워쉬</strong>
            <small>관리자 계정</small>
          </span>
          <Icon name="chevron" size={16} />
        </button>

        <div className="nav-label">MENU</div>
        <nav className="side-nav" aria-label="주 메뉴">
          {navigation.map((item) => (
            <button
              className={`nav-item ${item.view === activeView ? "nav-item-active" : ""}`}
              key={item.label}
              type="button"
              title={item.view ? undefined : "데모 준비 중"}
              onClick={() => {
                if (item.view) {
                  if (item.view === "vehicles") returnToVehicleList();
                  setActiveView(item.view);
                }
                setMobileMenuOpen(false);
              }}
              aria-current={item.view === activeView ? "page" : undefined}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.label === "차량 관리" && <span className="nav-count">{vehicles.length}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="help-card">
            <span className="help-icon"><Icon name="sparkle" size={17} /></span>
            <strong>처음이신가요?</strong>
            <p>차량과 정기 세차 일정을 등록하고 한곳에서 관리해 보세요.</p>
            <button type="button" onClick={() => setNotice("차량 등록부터 시작해 보세요!")}>
              이용 가이드 <Icon name="arrow" size={14} />
            </button>
          </div>
          <button className="profile-button" type="button">
            <span className="profile-avatar">김</span>
            <span className="profile-copy"><strong>김세차</strong><small>관리자</small></span>
            <span className="profile-dots">···</span>
          </button>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button
            className="mobile-menu-button"
            type="button"
            aria-label="메뉴 열기"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            <Icon name="menu" />
          </button>
          <div className="topbar-location">
            <span>
              {activeView === "vehicles"
                ? "차량 관리"
                : activeView === "schedule"
                  ? "세차 일정"
                  : activeView === "backup"
                    ? "백업"
                    : "직원 관리"}
            </span>
            <Icon name="chevron" size={15} />
            <strong>
              {activeView === "vehicles"
                ? isCreatingVehicle
                  ? editingVehicle
                    ? "차량 정보 수정"
                    : "신규 차량 등록"
                  : "등록 차량"
                : activeView === "schedule"
                  ? "날짜별 차량"
                  : activeView === "backup"
                    ? "차량 및 세차 일정 데이터"
                    : "세차 건수 및 급여"}
            </strong>
          </div>
          <div className="topbar-actions">
            <span className="today-label">2026년 12월 29일</span>
            <button className="icon-button notification-button" type="button" aria-label="알림">
              <Icon name="bell" size={19} />
              <span className="notification-dot" />
            </button>
            <span className="topbar-avatar">김</span>
          </div>
        </header>

        <main className="page-content">
          {isLoading ? (
            <div className="data-load-state" role="status">
              공유 데이터를 불러오는 중입니다.
            </div>
          ) : loadError ? (
            <div className="data-load-state data-load-error" role="alert">
              <strong>공유 데이터를 불러오지 못했습니다.</strong>
              <p>{notice}</p>
              <button
                className="submit-button"
                type="button"
                onClick={() => void refreshData()}
              >
                다시 시도
              </button>
            </div>
          ) : activeView === "vehicles" ? (
          <>
          <div className="page-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-dot" /> 차량 관리</div>
              <h1>
                {isCreatingVehicle
                  ? editingVehicle
                    ? "차량 정보 수정"
                    : "차량 관리"
                  : "등록된 차량"}
              </h1>
              <p>
                {isCreatingVehicle
                  ? editingVehicle
                    ? "차량 정보와 정기 세차 일정을 수정해 보세요."
                    : "차량 정보와 정기 세차 일정을 등록해 보세요."
                  : "등록된 차량을 조회하고 차량 정보를 관리하세요."}
              </p>
            </div>
            <div className="vehicle-heading-actions">
              {!isCreatingVehicle && (
                <div className="heading-meta">
                  <span className="secure-dot" />
                  인증 없는 공유 DB · 테스트 데이터만 입력
                </div>
              )}
              <button
                className="submit-button"
                onClick={() => {
                  if (isCreatingVehicle) {
                    returnToVehicleList();
                    return;
                  }
                  setForm(initialForm);
                  setEditingVehicleId(null);
                  setNotice("");
                  setRegistrationValidationError("");
                  setIsCreatingVehicle(true);
                }}
                type="button"
              >
                <Icon name={isCreatingVehicle ? "arrow" : "plus"} size={16} />
                {isCreatingVehicle ? "차량 목록으로" : "신규 차량 등록"}
              </button>
            </div>
          </div>

          {notice && (
            <div
              className={`notice notice-${noticeType}`}
              role={noticeType === "error" ? "alert" : "status"}
            >
              <span className="notice-icon"><Icon name={noticeType === "success" ? "check" : "bell"} size={16} /></span>
              {notice}
              <button type="button" aria-label="알림 닫기" onClick={() => setNotice("")}>×</button>
            </div>
          )}

          {isCreatingVehicle && (
            <>
              {editingVehicle && (
                <VehicleEditSchedulePanel
                  vehicle={editingVehicle}
                  isActive={form.isActive}
                  vehicleScheduleHorizon={vehicleScheduleHorizons.find(
                    (horizon) => horizon.vehicleId === editingVehicle.id,
                  )}
                  vehicleWashRecords={vehicleWashRecords}
                  vehiclePostponements={vehiclePostponements}
                  vehicleWashMemos={vehicleWashMemos}
                  vehicleWashReschedules={vehicleWashReschedules}
                  vehicleWashCancellations={vehicleWashCancellations}
                  vehicleWashAdditions={vehicleWashAdditions}
                  vehicleWashServiceOverrides={vehicleWashServiceOverrides}
                  onVehicleScheduleCancel={handleCancelVehicleWashSchedule}
                  onVehicleWashReschedule={handleSetVehicleWashReschedule}
                  onVehicleWashServiceOverrideChange={
                    handleSetVehicleWashServiceOverride
                  }
                  onVehicleScheduleAdd={handleAddVehicleWashSchedule}
                  onVehicleSchedulePeriodExtend={
                    handleExtendVehicleSchedulePeriod
                  }
                  onVehicleWashStatusChange={handleSetVehicleWashStatus}
                  onVehicleWashPostpone={handlePostponeVehicleWashSchedule}
                  onVehicleWashSpecialNoteChange={
                    handleSetVehicleWashSpecialNote
                  }
                />
              )}
              <div className="content-grid">
            <form
              className="registration-form"
              noValidate
              onSubmit={handleSubmit}
            >
              <VehicleFormSection
                description="차량 정보와 차주 연락처를 입력해 주세요. 결제 차량은 결제 정보에서 지정합니다."
                initiallyCollapsed={Boolean(editingVehicle)}
                number="01"
                title="차량 정보 및 차주 연락처"
              >

                <div className="field-grid">
                  <label className="field">
                    <span className="field-label">아파트명 <em>*</em></span>
                    <select
                      name="apartmentName"
                      required
                      value={form.apartmentName}
                      onChange={(event) =>
                        setForm({ ...form, apartmentName: event.target.value })
                      }
                    >
                      <option value="">아파트를 선택해 주세요</option>
                      {APARTMENTS.map((apartment) => (
                        <option key={apartment.value} value={apartment.value}>
                          {apartmentLabel(apartment.value)}
                        </option>
                      ))}
                    </select>
                    <span className="field-caption">
                      {form.apartmentName
                        ? `동 범위: ${apartmentRange(form.apartmentName)}`
                        : "등록 가능한 아파트 5곳 중 선택해 주세요."}
                    </span>
                  </label>
                  <label className="field">
                    <span className="field-label">차량 번호 <em>*</em></span>
                    <input
                      name="plate"
                      placeholder="예: 12가 3456"
                      required
                      value={form.plate}
                      onChange={(event) => setForm({ ...form, plate: event.target.value })}
                    />
                    {vehiclePlateConflict && (
                      <span
                        aria-live="polite"
                        className="field-caption vehicle-duplicate-warning"
                        role="status"
                      >
                        {vehiclePlateConflictMessage(
                          form.plate.trim(),
                          vehiclePlateConflict,
                        )}
                      </span>
                    )}
                  </label>
                </div>
                <div className="field-grid vehicle-spec-grid">
                  <label className="field">
                    <span className="field-label">차량 모델 <em>*</em></span>
                    <input
                      name="model"
                      placeholder="예: 현대 쏘나타"
                      required
                      value={form.model}
                      onChange={(event) => setForm({ ...form, model: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">차량 색상 <span className="optional">선택</span></span>
                    <input
                      name="color"
                      placeholder="예: 흰색"
                      value={form.color}
                      onChange={(event) => setForm({ ...form, color: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">차량 크기 <em>*</em></span>
                    <select
                      name="vehicleSize"
                      required
                      value={form.vehicleSize}
                      onChange={(event) => {
                        const value = event.target.value;
                        setForm({
                          ...form,
                          vehicleSize: isVehicleSize(value) ? value : "",
                        });
                      }}
                    >
                      <option value="">차량 크기를 선택해 주세요</option>
                      {VEHICLE_SIZES.map((size) => (
                        <option key={size.value} value={size.value}>
                          {size.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="field-grid vehicle-location-grid">
                  <label className="field">
                    <span className="field-label">아파트 동 <em>*</em></span>
                    <input
                      inputMode="numeric"
                      name="apartmentBuilding"
                      placeholder={
                        form.apartmentName
                          ? `${apartmentRange(form.apartmentName)} 중 입력`
                          : "아파트를 먼저 선택해 주세요"
                      }
                      required
                      value={form.apartmentBuilding}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          apartmentBuilding: event.target.value
                            .replace(/\D/g, "")
                            .slice(0, 4),
                        })
                      }
                    />
                    <span className="field-caption">
                      {form.apartmentName
                        ? `담당 가능 동: ${apartmentRange(form.apartmentName)}`
                        : "아파트별 담당 동 범위 내에서 입력해 주세요."}
                    </span>
                  </label>
                  <label className="field">
                    <span className="field-label">지하주차장 층 <span className="optional">선택</span></span>
                    <select
                      name="parkingFloor"
                      value={form.parkingFloor}
                      onChange={(event) =>
                        setForm({ ...form, parkingFloor: event.target.value })
                      }
                    >
                      <option value="">주차층 선택</option>
                      {form.parkingFloor &&
                        form.parkingFloor !== "지상" &&
                        !PARKING_FLOORS.includes(form.parkingFloor) && (
                          <option value={form.parkingFloor}>
                            {form.parkingFloor}
                          </option>
                        )}
                      {PARKING_FLOORS.map((floor) => (
                        <option key={floor} value={floor}>
                          지하 {floor.slice(1)}층 ({floor})
                        </option>
                      ))}
                      <option value="지상">지상</option>
                    </select>
                  </label>
                </div>
                <label className="field owner-contact-field">
                  <span className="field-label">
                    차주 연락처{" "}
                    {ownerPhoneOptional ? (
                      <span className="optional">묶음 차량 선택 시 선택</span>
                    ) : (
                      <em>*</em>
                    )}
                  </span>
                  <span className="input-with-icon">
                    <Icon name="phone" size={16} />
                    <input
                      autoComplete="tel"
                      inputMode="numeric"
                      name="ownerPhone"
                      placeholder="010-0000-0000"
                      required={!ownerPhoneOptional}
                      type="tel"
                      value={formatPhoneNumber(form.ownerPhone)}
                      onKeyDown={(event) => {
                        if (
                          form.ownerPhone === "010" &&
                          (event.key === "Backspace" || event.key === "Delete")
                        ) {
                          event.preventDefault();
                          setForm((current) => ({ ...current, ownerPhone: "" }));
                        }
                      }}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          ownerPhone: normalizeMobilePhoneInput(
                            event.target.value,
                          ),
                        }))
                      }
                    />
                  </span>
                </label>
                {editingVehicle && (
                  <label className="field vehicle-edit-status-field">
                    <span className="field-label">세차 상태</span>
                    <select
                      name="vehicleStatus"
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          isActive: event.target.value === "active",
                        }))
                      }
                      value={form.isActive ? "active" : "suspended"}
                    >
                      <option value="active">세차 진행</option>
                      <option value="suspended">세차 중단</option>
                    </select>
                    <span className="field-caption">
                      중단 상태의 차량은 세차 일정에서 제외됩니다.
                    </span>
                  </label>
                )}
              </VehicleFormSection>

              <VehicleFormSection
                className="schedule-card"
                description={
                  form.isRandomSchedule
                    ? "랜덤 세차 차량은 시작일 일정 한 건만 등록하며, 이후 일정은 건별로 추가합니다."
                    : "관리 주기와 실제 세차 빈도를 각각 선택해 주세요."
                }
                initiallyCollapsed={Boolean(editingVehicle)}
                number="02"
                title={
                  form.isRandomSchedule
                    ? "랜덤 세차 일정"
                    : "관리 주기 및 세차 빈도"
                }
              >
                <label className="field random-schedule-option">
                  <span className="field-label">일정 방식</span>
                  <span className="vat-option">
                    <input
                      checked={form.isRandomSchedule}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          isRandomSchedule: event.target.checked,
                          managementPeriod: event.target.checked
                            ? ""
                            : current.managementPeriod,
                          washFrequency: event.target.checked
                            ? ""
                            : current.washFrequency,
                          monthlyDay: event.target.checked
                            ? ""
                            : current.monthlyDay,
                          weekdays: event.target.checked
                            ? []
                            : current.weekdays,
                          interiorWashesPerPeriod: event.target.checked
                            ? ""
                            : current.interiorWashesPerPeriod,
                        }))
                      }
                      type="checkbox"
                    />
                    <span>랜덤 세차 (정기 주기 없이 일정 건별 관리)</span>
                  </span>
                  {form.isRandomSchedule && (
                    <span className="field-caption">
                      시작일에 일정 한 건을 등록합니다. 이후 세차 일정은 차량 일정 화면에서 직접 추가해 주세요.
                    </span>
                  )}
                </label>
                {!form.isRandomSchedule && (
                  <>
                <fieldset className="cycle-fieldset">
                  <legend className="field-label">관리 주기 (대분류) <em>*</em></legend>
                  <div className="cycle-options">
                    {MANAGEMENT_PERIODS.map((period) => (
                      <label
                        className={`cycle-option ${form.managementPeriod === period.value ? "cycle-option-selected" : ""}`}
                        key={period.value}
                      >
                        <input
                          checked={form.managementPeriod === period.value}
                          name="managementPeriod"
                          onChange={() =>
                            setForm({ ...form, managementPeriod: period.value })
                          }
                          type="radio"
                          value={period.value}
                        />
                        <span className="radio-indicator" />
                        <span className="cycle-copy">
                          <strong>{period.label}</strong>
                          <small>{period.description}</small>
                        </span>
                        {form.managementPeriod === period.value && (
                          <span className="cycle-check"><Icon name="check" size={13} /></span>
                        )}
                      </label>
                    ))}
                  </div>
                </fieldset>

                <fieldset className="weekday-fieldset frequency-fieldset">
                  <legend className="field-label">세차 주기 (소분류) <em>*</em></legend>
                  <div className="cycle-options cycle-options-three">
                    {WASH_FREQUENCIES.map((frequency) => (
                      <label
                        className={`cycle-option ${form.washFrequency === frequency.value ? "cycle-option-selected" : ""}`}
                        key={frequency.value}
                      >
                        <input
                          checked={form.washFrequency === frequency.value}
                          name="washFrequency"
                          onChange={() =>
                            setForm({
                              ...form,
                              washFrequency: frequency.value,
                              monthlyDay:
                                form.monthlyDay ||
                                (frequency.value === "monthly" && form.startDate
                                  ? Number(form.startDate.slice(8, 10))
                                  : ""),
                            })
                          }
                          type="radio"
                          value={frequency.value}
                        />
                        <span className="radio-indicator" />
                        <span className="cycle-copy">
                          <strong>{frequency.label}</strong>
                          <small>{frequency.description}</small>
                        </span>
                        {form.washFrequency === frequency.value && (
                          <span className="cycle-check"><Icon name="check" size={13} /></span>
                        )}
                      </label>
                    ))}
                  </div>
                </fieldset>

                {form.washFrequency === "monthly" ? (
                  <label className="field">
                    <span className="field-label">매월 세차 날짜 <em>*</em></span>
                    <select
                      name="monthlyDay"
                      required
                      value={form.monthlyDay}
                      onChange={(event) => {
                        const day = Number(event.target.value);
                        if (!Number.isInteger(day) || day < 1 || day > 31) {
                          setForm((current) => ({
                            ...current,
                            monthlyDay: "",
                          }));
                          return;
                        }
                        setForm((current) => ({
                          ...current,
                          monthlyDay: day,
                          startDate: current.startDate
                            ? dateAtDayOfMonth(current.startDate, day)
                            : current.startDate,
                        }));
                      }}
                    >
                      <option value="">날짜를 선택해 주세요</option>
                      {Array.from({ length: 31 }, (_, index) => index + 1).map(
                        (day) => (
                          <option key={day} value={day}>
                            매월 {day}일
                          </option>
                        ),
                      )}
                    </select>
                    <span className="field-caption">
                      해당 날짜가 없는 달은 말일로 적용하고, 금·토요일은 같은 달 안에서 목·일 중 더 가까운 날로 조정합니다.
                    </span>
                  </label>
                ) : (
                  <fieldset className="weekday-fieldset">
                    <legend className="field-label">세차 요일 <em>*</em><span className="field-hint">복수 선택 가능</span></legend>
                    <div className="weekday-options">
                      {CALENDAR_WEEKDAYS.map((day) => {
                        const selected = form.weekdays.includes(day.short);
                        return (
                          <button
                            aria-pressed={selected}
                            className={`weekday-button ${selected ? "weekday-selected" : ""} ${day.short === "일" ? "weekday-sunday" : ""} ${day.short === "금" ? "weekday-friday" : ""} ${day.short === "토" ? "weekday-saturday" : ""}`}
                            key={day.short}
                            onClick={() => toggleWeekday(day.short)}
                            type="button"
                          >
                            {day.short}
                          </button>
                        );
                      })}
                    </div>
                    <span className="field-caption">선택한 요일에 정기 세차 일정이 생성됩니다.</span>
                  </fieldset>
                )}
                  </>
                )}

                <div className="schedule-extra">
                  <label className="field">
                    <span className="field-label">
                      {form.isRandomSchedule
                        ? "시작일 일정 날짜"
                        : form.washFrequency === "monthly"
                          ? "첫 세차 기준일"
                          : "첫 세차 예정일"} <em>*</em>
                    </span>
                    <input
                      name="startDate"
                      required
                      type="date"
                      value={form.startDate}
                      onChange={(event) => {
                        const selectedDate = event.target.value;
                        setForm((current) => {
                          if (
                            current.washFrequency === "monthly" &&
                            typeof current.monthlyDay === "number"
                          ) {
                            return {
                              ...current,
                              startDate: dateAtDayOfMonth(
                                selectedDate,
                                current.monthlyDay,
                              ),
                            };
                          }
                          return {
                            ...current,
                            startDate: selectedDate,
                            monthlyDay:
                              current.washFrequency === "monthly" &&
                              selectedDate
                                ? Number(selectedDate.slice(8, 10))
                                : current.monthlyDay,
                          };
                        });
                      }}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">
                      {form.isRandomSchedule ? "기본 세차 종류" : "정기 세차 종류"} <em>*</em>
                    </span>
                    <select
                      name="service"
                      required
                      value={form.service}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (value === "") {
                          setForm({ ...form, service: "" });
                        } else if (isService(value)) {
                          setForm({
                            ...form,
                            service: value,
                          });
                        }
                      }}
                    >
                      <option value="">세차 종류를 선택해 주세요</option>
                      {form.service === "premium" && (
                        <option value="premium">프리미엄 세차 (기존 차량)</option>
                      )}
                      {form.service === "interior" && (
                        <option value="interior">내부만 (기존 차량)</option>
                      )}
                      <option value="standard">외부</option>
                      <option value="inside-out">외부+내부</option>
                    </select>
                  </label>
                </div>
                {form.service === "inside-out" && !form.isRandomSchedule && (
                  <label className="field interior-washes-per-period-field">
                    <span className="field-label">
                      관리 주기당 내부 세차 횟수 <em>*</em>
                    </span>
                    <select
                      name="interiorWashesPerPeriod"
                      required
                      value={form.interiorWashesPerPeriod}
                      onChange={(event) => {
                        const count = Number(event.target.value);
                        setForm({
                          ...form,
                          interiorWashesPerPeriod:
                            isInteriorWashesPerPeriod(count) ? count : "",
                        });
                      }}
                    >
                      <option value="">횟수를 선택해 주세요</option>
                      <option value="1">1회</option>
                      <option value="2">2회</option>
                    </select>
                    <span className="field-caption">
                      {managementPeriodLabel(form.managementPeriod, form.isRandomSchedule)}마다 진행할 내부 세차 횟수입니다.
                    </span>
                  </label>
                )}
                {form.washFrequency === "monthly" && !form.isRandomSchedule && (
                  <p className="field-caption schedule-shift-hint">
                    {form.monthlyDay && form.startDate
                      ? `매월 ${form.monthlyDay}일에 세차합니다. 첫 일정은 ${adjustMonthlyWashDate(form.startDate)}입니다.`
                      : "매월 세차 날짜를 선택해 주세요."}
                  </p>
                )}
                {form.service === "inside-out" && (
                  <span className="field-caption service-caption">
                    {form.isRandomSchedule
                      ? "랜덤 일정은 등록한 일정마다 외부+내부 세차로 처리됩니다. 필요하면 각 일정에서 종류를 변경할 수 있습니다."
                      : "1회는 첫 외부 세차일, 2회는 첫·중간 외부 세차일에 배정합니다. 외부 세차 일정이 부족하면 가능한 날짜에만 배정됩니다."}
                  </span>
                )}
                {form.service === "interior" && (
                  <span className="field-caption service-caption">
                    내부세차는 선택한 세차 주기와
                    {form.washFrequency === "monthly" ? " 날짜" : " 요일"}
                    에 맞춰 함께 관리됩니다.
                  </span>
                )}

              </VehicleFormSection>

              <VehicleFormSection
                className="vehicle-cost-card"
                description={
                  form.isRandomSchedule
                    ? "랜덤 세차 차량은 비용을 1회 세차 기준으로 입력합니다."
                    : editingVehicle
                    ? "관리 주기와 관계없이 비용은 1개월(4주) 기준으로 입력합니다."
                    : "비용은 1개월(4주) 기준으로 입력하고, 가족 묶음 합계를 함께 계산합니다."
                }
                initiallyCollapsed={Boolean(editingVehicle)}
                number="03"
                title={`세차 비용${editingVehicle ? " 수정" : ""}`}
              >

                <div className="payment-fields">
                  <label className="field">
                    <span className="field-label">외부 비용</span>
                    <input
                      inputMode="numeric"
                      name="externalCost"
                      onChange={(event) =>
                        setForm({
                          ...form,
                          externalCost: normalizeCostInput(
                            event.target.value,
                          ),
                        })
                      }
                      placeholder="0"
                      type="text"
                      value={form.externalCost}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">내부 비용</span>
                    <input
                      inputMode="numeric"
                      name="interiorCost"
                      onChange={(event) =>
                        setForm({
                          ...form,
                          interiorCost: normalizeCostInput(
                            event.target.value,
                          ),
                        })
                      }
                      placeholder="0"
                      type="text"
                      value={form.interiorCost}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">할인 비용</span>
                    <input
                      inputMode="numeric"
                      name="discountCost"
                      onChange={(event) =>
                        setForm({
                          ...form,
                          discountCost: normalizeCostInput(
                            event.target.value,
                          ),
                        })
                      }
                      placeholder="0"
                      type="text"
                      value={form.discountCost}
                    />
                  </label>
                </div>

                <label className="vat-option">
                  <input
                    checked={form.vatApplicable}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        vatApplicable: event.target.checked,
                      }))
                    }
                    type="checkbox"
                  />
                  <span>부가세 10% 별도 적용</span>
                </label>
                <span className="field-caption">
                  선택 시 외부·내부 비용에서 할인 비용을 뺀 금액의 10%를 더합니다.
                </span>

                {editingVehicle && (
                  <div className="field bundle-vehicle-field">
                    <span className="field-label">기존 가족 묶음</span>
                    <strong className="bundle-vehicle-summary">
                      {editingVehicle.billingGroupId
                        ? vehicles
                            .filter(
                              (vehicle) =>
                                vehicle.billingGroupId ===
                                  editingVehicle.billingGroupId &&
                                vehicle.id !== editingVehicle.id,
                            )
                            .map((vehicle) => `${formatVehiclePlate(vehicle.plate)} · ${vehicle.model}`)
                            .join(", ") || "연결된 차량 없음"
                        : "연결 없음"}
                    </strong>
                    <span className="field-caption">
                      차량 묶음 연결은 등록된 상태로 유지됩니다.
                    </span>
                  </div>
                )}

                <div className="cost-total-preview">
                  <div>
                    <span>
                      이 차량 세차 소계 ({vehicleCostBasisLabel({
                        managementPeriod: form.managementPeriod || "fourWeeks",
                        isRandomSchedule: form.isRandomSchedule,
                      })} 기준)
                    </span>
                    <strong>{formatWon(estimatedVehiclePeriodNetCost)}</strong>
                  </div>
                  <div>
                    <span>
                      이 차량 부가세 ({vehicleCostBasisLabel({
                        managementPeriod: form.managementPeriod || "fourWeeks",
                        isRandomSchedule: form.isRandomSchedule,
                      })} 기준)
                    </span>
                    <strong>{formatWon(estimatedVehicleVat)}</strong>
                  </div>
                  <div className="cost-total-preview-final">
                    <span>
                      {selectedBundleVehicles.length
                        ? `정기 차량 묶음 합계 (${estimatedBundleVehicleCount}대)`
                        : `최종 결제 금액 (${vehicleCostBasisLabel({
                            managementPeriod: form.managementPeriod || "fourWeeks",
                            isRandomSchedule: form.isRandomSchedule,
                          })} 기준)`}
                    </span>
                    <strong>{formatWon(estimatedBundleTotal)}</strong>
                  </div>
                  <small>
                    기본 입력 합계: 외부 {formatWon(estimatedBundleCosts.external)} · 내부{" "}
                    {formatWon(estimatedBundleCosts.interior)} · 할인{" "}
                    {formatWon(estimatedBundleCosts.discount)}
                  </small>
                  {separatelyChargedRandomVehicles.length > 0 && (
                    <small>
                      랜덤 차량별 별도 비용 (묶음 합계 제외):{" "}
                      {separatelyChargedRandomVehicles.map((item, index) => (
                        <span key={item.id}>
                          {index > 0 ? " · " : ""}
                          {item.plate} {formatWon(item.total)}
                        </span>
                      ))}
                    </small>
                  )}
                </div>
              </VehicleFormSection>

              <VehicleFormSection
                className="payment-card"
                description="가족 묶음에서 실제 결제하는 차량을 지정해 주세요."
                initiallyCollapsed={Boolean(editingVehicle)}
                number="04"
                title="결제 정보 및 묶음 차량"
              >

                <div className="field payer-vehicle-field">
                  <label className="field" htmlFor="payerVehicleSearch">
                    <span className="field-label">
                      실제 결제 차량{" "}
                      <span className="optional">다른 차량에 묶을 경우 검색</span>
                    </span>
                    <input
                      autoComplete="off"
                      id="payerVehicleSearch"
                      onChange={(event) =>
                        setPayerVehicleSearch(event.target.value)
                      }
                      placeholder="결제 차량번호 검색"
                      type="search"
                      value={payerVehicleSearch}
                    />
                  </label>
                  {selectedPayerVehicle && (
                    <div className="payer-vehicle-selection">
                      <span>결제 차량</span>
                      <strong>
                        {formatVehiclePlate(selectedPayerVehicle.plate)} ·{" "}
                        {formatPhoneNumber(selectedPayerPhone)}
                      </strong>
                      <button
                        onClick={() =>
                          setForm((current) => ({
                            ...current,
                            payerVehicleId: "",
                          }))
                        }
                        type="button"
                      >
                        묶음 연결 해제
                      </button>
                    </div>
                  )}
                  {payerVehicleSearchTerm && (
                    <div
                      aria-label="결제 차량 검색 결과"
                      className="payer-vehicle-results"
                      role="group"
                    >
                      {matchingPayerVehicles.length ? (
                        matchingPayerVehicles.map((vehicle) => (
                          <button
                            className="payer-vehicle-result"
                            key={vehicle.id}
                            onClick={() => {
                              setForm((current) => ({
                                ...current,
                                payerVehicleId: vehicle.id,
                              }));
                              setPayerVehicleSearch("");
                            }}
                            type="button"
                          >
                            <strong>{formatVehiclePlate(vehicle.plate)}</strong>
                            <span>
                              {vehicle.model} ·{" "}
                              {formatPhoneNumber(
                                vehicle.payerPhone || vehicle.ownerPhone,
                              )}
                            </span>
                          </button>
                        ))
                      ) : (
                        <p className="payer-vehicle-empty">
                          차량번호가 일치하는 결제 차량이 없습니다.
                        </p>
                      )}
                    </div>
                  )}
                  <span className="field-caption">
                    다른 차량을 선택하지 않으면 현재 차량이 결제 차량입니다. 선택한 경우 현재 차량은 해당 결제 차량의 묶음으로 등록됩니다.
                  </span>
                </div>

                {form.payerVehicleId ? (
                  <div className="bundle-payment-notice">
                    결제 정보와 결제자 연락처는 선택한 결제 차량에서 관리합니다.
                  </div>
                ) : (
                  <>
                <div className="payment-fields">
                  <label className="field">
                    <span className="field-label">결제 수단 <em>*</em></span>
                    <select
                      name="paymentMethod"
                      required
                      value={form.paymentMethod}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (value === "") {
                          setForm({ ...form, paymentMethod: "" });
                        } else if (isPaymentMethod(value)) {
                          setForm({
                            ...form,
                            paymentMethod: value,
                          });
                        }
                      }}
                    >
                      <option value="">결제 수단을 선택해 주세요</option>
                      {PAYMENT_METHODS.map((method) => (
                        <option key={method.value} value={method.value}>
                          {method.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">결제 구분 <em>*</em></span>
                    <select
                      name="billingTiming"
                      required
                      value={form.billingTiming}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (value === "") {
                          setForm({ ...form, billingTiming: "" });
                        } else if (isBillingTiming(value)) {
                          setForm({
                            ...form,
                            billingTiming: value,
                          });
                        }
                      }}
                    >
                      <option value="">선불/후불/자동이체를 선택해 주세요</option>
                      {BILLING_TIMINGS.map((timing) => (
                        <option
                          disabled={
                            form.isRandomSchedule &&
                            timing.value === "automatic_debit"
                          }
                          key={timing.value}
                          value={timing.value}
                        >
                          {timing.label}
                        </option>
                      ))}
                    </select>
                    {form.isRandomSchedule && (
                      <span className="field-caption">
                        랜덤 세차는 관리 주기가 없어 자동이체를 사용할 수 없습니다.
                      </span>
                    )}
                  </label>
                </div>

                {form.paymentMethod === "transfer" && (
                  <label className="field payer-names-field">
                    <span className="field-label">입금자명</span>
                    <textarea
                      name="payerNames"
                      onChange={(event) =>
                        setForm({
                          ...form,
                          payerNames: event.target.value,
                        })
                      }
                      placeholder={"예: 김민수\n박지영"}
                      rows={3}
                      value={form.payerNames}
                    />
                    <span className="field-caption">
                      여러 이름은 한 줄에 하나씩 입력하면 차량 검색에서 찾을 수 있습니다.
                    </span>
                  </label>
                )}

                <label className="tax-invoice-option">
                  <input
                    checked={form.taxInvoiceRequired}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        taxInvoiceRequired: event.target.checked,
                        businessRegistrationNumber: event.target.checked
                          ? current.businessRegistrationNumber
                          : "",
                        taxInvoiceEmail: event.target.checked
                          ? current.taxInvoiceEmail
                          : "",
                      }))
                    }
                    type="checkbox"
                  />
                  <span>세금계산서 발행이 필요해요</span>
                </label>

                {form.taxInvoiceRequired && (
                  <div className="payment-fields tax-invoice-fields">
                    <label className="field">
                      <span className="field-label">사업자등록번호 <em>*</em></span>
                      <input
                        autoComplete="off"
                        inputMode="numeric"
                        maxLength={12}
                        name="businessRegistrationNumber"
                        pattern="[0-9]{3}-[0-9]{2}-[0-9]{5}"
                        placeholder="예: 123-45-67890"
                        required
                        title="사업자등록번호 숫자 10자리를 입력해 주세요."
                        value={formatBusinessRegistrationNumber(
                          form.businessRegistrationNumber,
                        )}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            businessRegistrationNumber: event.target.value
                              .replace(/\D/g, "")
                              .slice(0, 10),
                          })
                        }
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">세금계산서 이메일 <em>*</em></span>
                      <input
                        autoComplete="email"
                        maxLength={254}
                        name="taxInvoiceEmail"
                        placeholder="예: billing@example.com"
                        required
                        type="email"
                        value={form.taxInvoiceEmail}
                        onChange={(event) =>
                          setForm({ ...form, taxInvoiceEmail: event.target.value })
                        }
                      />
                    </label>
                  </div>
                )}
                  </>
                )}
                <label className="field note-field">
                  <span className="field-label">
                    요청 사항 <span className="optional">선택</span>
                  </span>
                  <textarea
                    name="note"
                    placeholder="차량 관리 시 참고할 내용을 입력해 주세요."
                    rows={3}
                    value={form.note}
                    onChange={(event) =>
                      setForm({ ...form, note: event.target.value })
                    }
                  />
                </label>
              </VehicleFormSection>

              <div className="form-footer">
                <span><em>*</em> 표시는 필수 입력 항목입니다.</span>
                <button
                  className="submit-button"
                  disabled={isSavingVehicle}
                  type="submit"
                >
                  <Icon name={editingVehicle ? "check" : "plus"} size={18} />
                  {isSavingVehicle
                    ? "저장 중..."
                    : editingVehicle
                      ? "수정 저장"
                      : "차량 등록하기"}
                </button>
              </div>
            </form>

            <aside className="right-rail">
              <section className="preview-card">
                <div className="preview-topline">
                  <span className="preview-label"><span /> SCHEDULE PREVIEW</span>
                  <span className="preview-live">LIVE</span>
                </div>
                <div className="preview-car">
                  <div className="car-illustration">
                    <Icon name="car" size={48} />
                  </div>
                  <strong>
                    {form.plate ? formatVehiclePlate(form.plate) : "차량 번호"}
                  </strong>
                  <span>{form.model || "차량 모델을 입력해 주세요"}</span>
                </div>
                <div className="preview-divider" />
                <div className="preview-detail">
                  <span className="detail-icon"><Icon name="clock" size={17} /></span>
                  <div>
                    <small>관리 기준 (대분류)</small>
                    <strong>
                      {managementPeriodLabel(
                        form.managementPeriod,
                        form.isRandomSchedule,
                      )}
                    </strong>
                  </div>
                </div>
                <div className="preview-detail">
                  <span className="detail-icon"><Icon name="calendar" size={17} /></span>
                  <div>
                    <small>세차 주기 (소분류)</small>
                    <strong>
                      {washFrequencyLabel(
                        form.washFrequency,
                        form.isRandomSchedule,
                      )}
                    </strong>
                  </div>
                </div>
                <div className="preview-detail">
                  <span className="detail-icon"><Icon name="car" size={17} /></span>
                  <div>
                    <small>주차 위치</small>
                    <strong>
                      {[form.apartmentName, form.apartmentBuilding, form.parkingFloor]
                        .filter(Boolean)
                        .join(" · ") || "미입력"}
                    </strong>
                  </div>
                </div>
                <div className="preview-detail">
                  <span className="detail-icon"><Icon name="calendar" size={17} /></span>
                  <div>
                    <small>
                      {form.washFrequency === "monthly" && !form.isRandomSchedule
                        ? "매월 세차 날짜"
                        : "세차 요일"}
                    </small>
                    <strong>
                      {form.isRandomSchedule
                        ? "건별 일정"
                        : form.washFrequency === "monthly"
                          ? typeof form.monthlyDay === "number"
                            ? `매월 ${form.monthlyDay}일`
                            : "날짜를 선택해 주세요"
                        : form.weekdays.length
                          ? sortWeekdaysSundayFirst(form.weekdays).map((day) => `${day}요일`).join(", ")
                          : "요일을 선택해 주세요"}
                    </strong>
                  </div>
                </div>
                <div className="preview-detail">
                  <span className="detail-icon"><Icon name="sparkle" size={17} /></span>
                  <div>
                    <small>첫 세차 예정일</small>
                    <strong>
                      {formatDate(
                        !form.isRandomSchedule &&
                        form.washFrequency === "monthly"
                          ? adjustMonthlyWashDate(form.startDate)
                          : form.startDate,
                      )}
                    </strong>
                  </div>
                </div>
                <div className="next-visit">
                  <span className="next-visit-dot" />
                  <span>
                    {form.isRandomSchedule
                      ? "정기 다음 일정"
                      : form.washFrequency === "monthly"
                        ? "다음 세차일"
                        : "가장 가까운 선택 요일"}
                  </span>
                  <strong>
                    {form.isRandomSchedule
                      ? "직접 추가"
                      : nextWash
                      ? new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric" }).format(nextWash)
                      : form.washFrequency === "monthly"
                        ? "날짜 선택 후 표시"
                        : "요일 선택 후 표시"}
                  </strong>
                </div>
              </section>

              <section className="tip-card">
                <div className="tip-icon"><Icon name="sparkle" size={18} /></div>
                <div>
                  <strong>정기 세차, 더 간편하게</strong>
                  <p>등록 후 세차 일정과 고객 정보를 한눈에 확인할 수 있어요.</p>
                </div>
              </section>
            </aside>
              </div>
            </>
          )}

          {!isCreatingVehicle && <section className="recent-section vehicle-management-list">
            <div className="recent-heading">
              <div>
                <h2>등록 차량 목록</h2>
                <p>차량별 기본 정보와 세차 종류를 확인할 수 있어요.</p>
              </div>
              <span className="recent-count">
                {filteredVehicles.length}
                {vehicleSearchTerm || hasVehicleConditionFilters
                  ? ` / ${vehicles.length}`
                  : ""}
                대 등록
              </span>
            </div>
            <div className="vehicle-list-controls">
              <label className="field vehicle-search-field">
                <span className="field-label">차량 검색</span>
                <input
                  aria-label="차량 검색"
                  onChange={(event) => setVehicleSearch(event.target.value)}
                  placeholder="선택한 아파트에서 번호, 차종, 동, 연락처, 입금자명 검색"
                  type="search"
                  value={vehicleSearch}
                />
              </label>
              <div className="vehicle-condition-filters">
                <div className="vehicle-condition-heading">
                  <span className="field-label">상세 조건</span>
                  <button
                    className="vehicle-condition-reset"
                    disabled={!hasVehicleConditionFilters}
                    onClick={() => {
                      setSelectedVehicleApartments(
                        APARTMENTS.map((apartment) => apartment.value),
                      );
                      setVehiclePaymentMethodFilter("");
                      setVehicleBillingTimingFilter("");
                      setVehicleManagementPeriodFilter("");
                      setVehicleWashFrequencyFilter("");
                      setVehicleServiceFilter("");
                      setVehicleStatusFilter("");
                    }}
                    type="button"
                  >
                    조건 초기화
                  </button>
                </div>
                <div className="vehicle-condition-grid">
                  <fieldset className="vehicle-apartment-condition">
                    <legend className="field-label">아파트</legend>
                    <div
                      aria-label="아파트 조건"
                      className="vehicle-apartment-filter-options"
                      role="group"
                    >
                      <label
                        className={`vehicle-apartment-filter-option ${selectedVehicleApartments.length === APARTMENTS.length ? "vehicle-apartment-filter-option-selected" : ""}`}
                      >
                        <input
                          checked={
                            selectedVehicleApartments.length ===
                            APARTMENTS.length
                          }
                          onChange={toggleAllVehicleApartments}
                          type="checkbox"
                        />
                        <span>전체</span>
                      </label>
                      {APARTMENTS.map((apartment) => (
                        <label
                          className={`vehicle-apartment-filter-option ${selectedVehicleApartments.includes(apartment.value) ? "vehicle-apartment-filter-option-selected" : ""}`}
                          key={apartment.value}
                        >
                          <input
                            checked={selectedVehicleApartments.includes(
                              apartment.value,
                            )}
                            onChange={() =>
                              toggleVehicleApartment(apartment.value)
                            }
                            type="checkbox"
                          />
                          <span>{apartment.value}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <label className="field">
                    <span className="field-label">결제 수단</span>
                    <select
                      aria-label="결제 수단 조건"
                      onChange={(event) =>
                        setVehiclePaymentMethodFilter(event.target.value)
                      }
                      value={vehiclePaymentMethodFilter}
                    >
                      <option value="">전체</option>
                      {PAYMENT_METHODS.map((method) => (
                        <option key={method.value} value={method.value}>
                          {method.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">결제 구분</span>
                    <select
                      aria-label="결제 구분 조건"
                      onChange={(event) =>
                        setVehicleBillingTimingFilter(event.target.value)
                      }
                      value={vehicleBillingTimingFilter}
                    >
                      <option value="">전체</option>
                      {BILLING_TIMINGS.map((timing) => (
                        <option key={timing.value} value={timing.value}>
                          {timing.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">관리 주기</span>
                    <select
                      aria-label="관리 주기 조건"
                      onChange={(event) =>
                        setVehicleManagementPeriodFilter(event.target.value)
                      }
                      value={vehicleManagementPeriodFilter}
                    >
                      <option value="">전체</option>
                      {MANAGEMENT_PERIODS.map((period) => (
                        <option key={period.value} value={period.value}>
                          {period.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">세차 주기</span>
                    <select
                      aria-label="세차 주기 조건"
                      onChange={(event) =>
                        setVehicleWashFrequencyFilter(event.target.value)
                      }
                      value={vehicleWashFrequencyFilter}
                    >
                      <option value="">전체</option>
                      {WASH_FREQUENCIES.map((frequency) => (
                        <option key={frequency.value} value={frequency.value}>
                          {frequency.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">세차 종류</span>
                    <select
                      aria-label="세차 종류 조건"
                      onChange={(event) =>
                        setVehicleServiceFilter(event.target.value)
                      }
                      value={vehicleServiceFilter}
                    >
                      <option value="">전체</option>
                      {SERVICE_FILTER_OPTIONS.map((service) => (
                        <option key={service} value={service}>
                          {serviceLabel(service)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">차량 상태</span>
                    <select
                      aria-label="차량 상태 조건"
                      onChange={(event) =>
                        setVehicleStatusFilter(event.target.value)
                      }
                      value={vehicleStatusFilter}
                    >
                      <option value="">전체</option>
                      <option value="active">세차 진행</option>
                      <option value="suspended">세차 중단</option>
                    </select>
                  </label>
                </div>
              </div>
            </div>
            {vehicles.length ? (
              filteredVehicles.length ? (
              <div className="vehicle-apartment-groups">
                {APARTMENTS.map((apartment) => {
                  const apartmentVehicles = filteredVehicles.filter(
                    (vehicle) =>
                      vehicle.apartmentName === apartment.value,
                  );
                  if (!apartmentVehicles.length) return null;
                  const activeCount = apartmentVehicles.filter(
                    (vehicle) => vehicle.isActive,
                  ).length;
                  const displayedVehicles: Vehicle[] = [];
                  const displayedVehicleIds = new Set<string>();
                  for (const vehicle of apartmentVehicles) {
                    if (displayedVehicleIds.has(vehicle.id)) continue;
                    const bundleVehicles = vehicle.billingGroupId
                      ? apartmentVehicles.filter(
                          (item) =>
                            item.billingGroupId === vehicle.billingGroupId,
                        )
                      : [];
                    const adjacentVehicles =
                      bundleVehicles.length > 1 ? bundleVehicles : [vehicle];
                    displayedVehicles.push(...adjacentVehicles);
                    adjacentVehicles.forEach((item) =>
                      displayedVehicleIds.add(item.id),
                    );
                  }
                  return (
                    <section
                      className="vehicle-apartment-group"
                      key={apartment.value}
                    >
                      <div className="vehicle-apartment-heading">
                        <h3>
                          {highlightSearchMatch(
                            apartmentLabel(apartment.value),
                            vehicleSearch,
                          )}
                        </h3>
                        <span>
                          {apartmentVehicles.length}대 · 진행 {activeCount}대 · 중단{" "}
                          {apartmentVehicles.length - activeCount}대
                        </span>
                      </div>
                      <div className="vehicle-list">
                        {displayedVehicles.map((vehicle) => {
                          const groupVehicles = vehicle.billingGroupId
                            ? vehicles.filter(
                                (item) =>
                                  item.billingGroupId ===
                                    vehicle.billingGroupId &&
                                  item.id !== vehicle.id,
                              )
                            : [];
                          const payerVehicleId = vehicle.billingGroupId
                            ? vehicles.find(
                                (item) =>
                                  item.billingGroupId ===
                                    vehicle.billingGroupId &&
                                  item.payerVehicleId !== null,
                              )?.payerVehicleId
                            : null;
                          const paymentVehicle = payerVehicleId
                            ? vehicles.find(
                                (item) => item.id === payerVehicleId,
                              ) ?? vehicle
                            : vehicle;
                          const bundleCostVehicles = vehicles.filter(
                            (item) =>
                              item.billingGroupId === vehicle.billingGroupId &&
                              item.isRandomSchedule !== true,
                          );
                          const bundleCost =
                            payerVehicleId === vehicle.id &&
                            bundleCostVehicles.length > 0
                              ? bundleCostVehicles.reduce(
                                  (total, item) =>
                                    total + vehicleTotalCost(item),
                                  0,
                                )
                              : null;
                          return (
                            <article
                              className={`vehicle-row vehicle-management-row ${vehicle.isActive ? "" : "vehicle-row-suspended"} ${groupVehicles.length > 0 ? "vehicle-bundle-row" : ""}`}
                              key={vehicle.id}
                            >
                              <button
                                aria-label={`${formatVehiclePlate(vehicle.plate)} 정보 수정`}
                                className="vehicle-management-row-main"
                                onClick={() => beginVehicleEdit(vehicle)}
                                type="button"
                              >
                                <span className="vehicle-row-icon">
                                  <Icon name="car" size={19} />
                                </span>
                                <span className="vehicle-main">
                                  <strong className={vehiclePlateClassName(vehicle.plate)}>
                                    {highlightSearchMatch(
                                      formatVehiclePlate(vehicle.plate),
                                      vehicleSearch,
                                    )}
                                    {groupVehicles.length > 0 && (
                                      <span className="vehicle-bundle-plates">
                                        {highlightSearchMatch(
                                          ` · 묶음 ${groupVehicles
                                            .map((item) => item.plate.slice(-4))
                                            .join(", ")}`,
                                          vehicleSearch,
                                        )}
                                      </span>
                                    )}
                                    {paymentVehicle.paymentMethod === "transfer" &&
                                      paymentVehicle.payerNames.length > 0 && (
                                        <span className="vehicle-payer-names">
                                          {highlightSearchMatch(
                                            ` · 입금자명 ${paymentVehicle.payerNames.join(", ")}`,
                                            vehicleSearch,
                                          )}
                                        </span>
                                      )}
                                  </strong>
                                  <span>
                                    {highlightSearchMatch(
                                      [
                                        vehicle.model,
                                        vehicleSizeLabel(vehicle.vehicleSize),
                                        vehicle.apartmentBuilding
                                          ? `${vehicle.apartmentBuilding}동`
                                          : "",
                                        vehicle.parkingFloor,
                                      ]
                                        .filter(Boolean)
                                        .join(" · "),
                                      vehicleSearch,
                                    )}
                                  </span>
                                  <small className="vehicle-cost-summary">
                                    {vehicleCostBasisLabel(vehicle)} 기준{" "}
                                    {formatWon(vehicleTotalCost(vehicle))}
                                    {vehicle.vatApplicable ? " (부가세 포함)" : ""}
                                    {bundleCost !== null
                                      ? ` · 정기 묶음 합계 ${formatWon(bundleCost)}`
                                      : ""}
                                  </small>
                                </span>
                                <span className="vehicle-status">
                                  <span /> {vehicleServiceLabel(vehicle)}
                                </span>
                                {!vehicle.isActive && (
                                  <span className="vehicle-state-badge vehicle-state-badge-suspended">
                                    일시 중단
                                  </span>
                                )}
                              </button>
                              <div className="vehicle-row-actions">
                                <button
                                  aria-label={`${formatVehiclePlate(vehicle.plate)} 차량 삭제`}
                                  className="vehicle-delete-button"
                                  disabled={deletingVehicleId === vehicle.id}
                                  onClick={() => void handleDeleteVehicle(vehicle)}
                                  type="button"
                                >
                                  {deletingVehicleId === vehicle.id
                                    ? "삭제 중..."
                                    : "삭제"}
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
              ) : shouldOfferAllApartmentSearch ? (
                <div className="empty-state vehicle-search-fallback">
                  <span className="empty-icon">
                    <Icon name="car" size={22} />
                  </span>
                  <div>
                    <strong>선택한 아파트에서 차량을 찾지 못했어요</strong>
                    <p>전체 아파트를 대상으로 다시 검색할까요?</p>
                    <div className="vehicle-search-fallback-actions">
                      <button
                        className="vehicle-search-fallback-confirm"
                        onClick={() =>
                          setSelectedVehicleApartments(
                            APARTMENTS.map((apartment) => apartment.value),
                          )
                        }
                        type="button"
                      >
                        네, 전체에서 검색
                      </button>
                      <button
                        className="vehicle-search-fallback-dismiss"
                        onClick={() =>
                          setDismissedVehicleSearchFallback(vehicleSearchTerm)
                        }
                        type="button"
                      >
                        아니요
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="empty-state">
                  <span className="empty-icon"><Icon name="car" size={22} /></span>
                  <div><strong>검색 결과가 없어요</strong><p>아파트 선택이나 검색어를 바꿔 보세요.</p></div>
                </div>
              )
            ) : (
              <div className="empty-state">
                <span className="empty-icon"><Icon name="car" size={22} /></span>
                <div><strong>아직 등록된 차량이 없어요</strong><p>신규 차량 등록 버튼을 눌러 첫 차량을 등록해 보세요.</p></div>
              </div>
            )}
            {vehicles.length > 0 && (
              <p className="vehicle-management-note">
                세차 중단 차량은 일정에서 제외되며, 다시 시작하면 기존 주기로 관리됩니다. 차량 정보와 세차 상태 기록은 유지됩니다.
              </p>
            )}
          </section>}

          <footer className="page-footer">
            <span>© 2026 팬텀카워쉬. 세차 관리의 새로운 기준.</span>
            <span><span className="secure-dot" /> DEMO MODE</span>
          </footer>
          </>
          ) : activeView === "schedule" ? (
            <ScheduleManagement
              employees={employees}
              logs={logs}
              vehiclePostponements={vehiclePostponements}
              vehicleWashAdditions={vehicleWashAdditions}
              vehicleWashCancellations={vehicleWashCancellations}
              vehicleWashMemos={vehicleWashMemos}
              vehicleWashRecords={vehicleWashRecords}
              vehicleWashReschedules={vehicleWashReschedules}
              vehicleWashServiceOverrides={vehicleWashServiceOverrides}
              vehicleScheduleHorizons={vehicleScheduleHorizons}
              vehicles={vehicles}
              onVehicleScheduleCancel={handleCancelVehicleWashSchedule}
              onVehicleWashReschedule={handleSetVehicleWashReschedule}
              onVehicleScheduleAdd={handleAddVehicleWashSchedule}
              onVehicleSchedulePeriodExtend={
                handleExtendVehicleSchedulePeriod
              }
              onVehicleWashStatusChange={handleSetVehicleWashStatus}
              onVehicleWashPostpone={handlePostponeVehicleWashSchedule}
              onVehicleWashSpecialNoteChange={
                handleSetVehicleWashSpecialNote
              }
              onVehicleEdit={openVehicleEditor}
            />
          ) : activeView === "backup" ? (
            <>
              <div className="page-heading backup-page-heading">
                <div>
                  <div className="eyebrow">
                    <span className="eyebrow-dot" /> 데이터 관리
                  </div>
                  <h1>백업</h1>
                  <p>
                    등록 차량과 세차 일정 데이터를 파일로 내보내거나 복원하세요.
                  </p>
                </div>
                <div className="vehicle-backup-actions">
                  <button
                    className="vehicle-backup-button"
                    disabled={
                      isImportingBackup ||
                      isOverwritingBackupSchedule ||
                      vehicles.length === 0
                    }
                    onClick={exportWorkspaceBackup}
                    type="button"
                  >
                    백업 내보내기
                  </button>
                  <button
                    className="vehicle-backup-button"
                    disabled={
                      isImportingBackup || isOverwritingBackupSchedule
                    }
                    onClick={() => backupInputRef.current?.click()}
                    type="button"
                  >
                    {isImportingBackup ? "백업 적용 중..." : "백업 가져오기"}
                  </button>
                  <input
                    accept="application/json,.json"
                    aria-label="백업 파일 선택"
                    className="vehicle-backup-file-input"
                    onChange={(event) => {
                      const input = event.currentTarget;
                      const file = input.files?.[0] ?? null;
                      void importWorkspaceBackup(file).finally(() => {
                        input.value = "";
                      });
                    }}
                    ref={backupInputRef}
                    type="file"
                  />
                </div>
              </div>
              {backupNotice && (
                <div
                  className={`notice${backupNoticeType === "error" ? " notice-error" : ""}`}
                  role={backupNoticeType === "error" ? "alert" : "status"}
                >
                  <span className="notice-icon">
                    <Icon
                      name={backupNoticeType === "error" ? "bell" : "check"}
                      size={14}
                    />
                  </span>
                  <span>{backupNotice}</span>
                </div>
              )}
              {backupScheduleConflict && (
                <section
                  aria-labelledby="backup-schedule-conflict-title"
                  className="backup-schedule-conflict"
                >
                  <h2 id="backup-schedule-conflict-title">
                    {backupScheduleConflict.vehicle.apartmentName}
                    {" · "}
                    {formatVehiclePlate(backupScheduleConflict.vehicle.plate)}
                    {" "}실제 세차 일정 충돌 비교
                  </h2>
                  <p>
                    {backupScheduleConflict.rescheduleConflict
                      ? "백업 변경 일정과 현재 일정이 같은 날짜를 사용해 충돌합니다. 변경 전후 날짜를 비교했습니다."
                      : `관리 주기 종료일은 비교하지 않고, 겹치는 관리 기간의 실제 세차 일정만 비교했습니다. 공통 일정 ${backupScheduleConflict.sharedDateCount}건이 일치합니다.`}
                  </p>
                  <div className="backup-conflict-comparison">
                    {backupScheduleConflict.rescheduleConflict ? (
                      <article className="backup-conflict-panel">
                        <h3>백업 변경 일정</h3>
                        <ul className="backup-conflict-dates">
                          <li>
                            {backupScheduleConflict.rescheduleConflict.backupReschedule.scheduledDate}
                            {" → "}
                            {backupScheduleConflict.rescheduleConflict.backupReschedule.rescheduledDate}
                          </li>
                        </ul>
                      </article>
                    ) : (
                      <article className="backup-conflict-panel">
                        <h3>
                          백업에만 있는 실제 세차 일정
                          {" "}({backupScheduleConflict.backupOnlyDates.length})
                        </h3>
                        {backupScheduleConflict.backupOnlyDates.length ? (
                          <ul className="backup-conflict-dates">
                            {backupScheduleConflict.backupOnlyDates
                              .slice(0, 30)
                              .map((date) => <li key={date}>{date}</li>)}
                          </ul>
                        ) : (
                          <p>없음</p>
                        )}
                        {backupScheduleConflict.backupOnlyDates.length > 30 && (
                          <small>
                            외 {backupScheduleConflict.backupOnlyDates.length - 30}건
                          </small>
                        )}
                      </article>
                    )}
                    <span
                      aria-hidden="true"
                      className="backup-conflict-divider"
                    >
                      비교
                    </span>
                    {backupScheduleConflict.rescheduleConflict ? (
                      <article className="backup-conflict-panel">
                        <h3>현재 데이터의 충돌 일정</h3>
                        <ul className="backup-conflict-dates">
                          <li>
                            {backupScheduleConflict.rescheduleConflict.currentDescription}
                          </li>
                        </ul>
                      </article>
                    ) : (
                      <article className="backup-conflict-panel">
                        <h3>
                          현재 데이터에만 있는 실제 세차 일정
                          {" "}({backupScheduleConflict.currentOnlyDates.length})
                        </h3>
                        {backupScheduleConflict.currentOnlyDates.length ? (
                          <ul className="backup-conflict-dates">
                            {backupScheduleConflict.currentOnlyDates
                              .slice(0, 30)
                              .map((date) => <li key={date}>{date}</li>)}
                          </ul>
                        ) : (
                          <p>없음</p>
                        )}
                        {backupScheduleConflict.currentOnlyDates.length > 30 && (
                          <small>
                            외 {backupScheduleConflict.currentOnlyDates.length - 30}건
                          </small>
                        )}
                      </article>
                    )}
                  </div>
                  <p>
                    {backupScheduleConflict.rescheduleConflict
                      ? "백업 일정으로 덮어쓰면 해당 차량의 일정 자료를 백업 기준으로 교체합니다. 기존 일정 유지를 선택하면 충돌한 변경 일정만 건너뛰고 나머지 백업을 계속 가져옵니다."
                      : "한쪽에만 표시된 날짜는 겹치는 기간의 실제 일정 차이입니다. 백업 일정으로 덮어쓰거나, 기존 일정 유지를 선택해 이 차량의 일정 자료는 건너뛰고 나머지 백업을 계속 가져올 수 있습니다."}
                  </p>
                  <div className="backup-conflict-actions">
                    <button
                      className="vehicle-backup-button backup-overwrite-button"
                      disabled={isOverwritingBackupSchedule}
                      onClick={handleOverwriteBackupSchedule}
                      type="button"
                    >
                      {isOverwritingBackupSchedule
                        ? "백업 일정 덮어쓰는 중..."
                        : "백업 일정으로 덮어쓰기"}
                    </button>
                    <button
                      className="vehicle-backup-button backup-keep-button"
                      disabled={isOverwritingBackupSchedule}
                      onClick={handleKeepCurrentBackupSchedule}
                      type="button"
                    >
                      기존 일정 유지하고 계속 가져오기
                    </button>
                  </div>
                </section>
              )}
              <section className="recent-section backup-data-section">
                <div className="recent-heading">
                  <div>
                    <h2>백업에 포함되는 데이터</h2>
                    <p>
                      차량 정보와 현재 저장된 세차 일정 정보를 함께 보관합니다.
                    </p>
                  </div>
                </div>
                <div className="backup-data-grid">
                  <article>
                    <strong>등록 차량</strong>
                    <span>{vehicles.length}대</span>
                  </article>
                  <article>
                    <strong>세차 완료 · 연기</strong>
                    <span>
                      {vehicleWashRecords.length + vehiclePostponements.length}건
                    </span>
                  </article>
                  <article>
                    <strong>특이 사항</strong>
                    <span>{vehicleWashMemos.length}건</span>
                  </article>
                  <article>
                    <strong>단일 추가 일정</strong>
                    <span>{vehicleWashAdditions.length}건</span>
                  </article>
                  <article>
                    <strong>일정 변경 · 관리 범위</strong>
                    <span>
                      {vehicleWashReschedules.length +
                        vehicleWashCancellations.length +
                        vehicleScheduleHorizons.length}
                      건
                    </span>
                  </article>
                </div>
                <p className="vehicle-management-note">
                  가져오기는 백업 데이터와 현재 데이터를 병합합니다. 백업 파일에 없는 차량과 일정 정보는 삭제되지 않습니다.
                </p>
              </section>
            </>
          ) : (
            <PayrollManagement
              employees={employees}
              logs={logs}
              payments={payments}
              onEmployeeCreate={handleCreateEmployee}
              onEmployeeRateSave={handleSaveEmployeeRate}
              onWashLogSave={handleSaveWashLog}
              onPaymentSave={handleSavePayment}
              onPaymentDelete={handleDeletePayment}
            />
          )}
          {pendingVehicleRegistration && (
            <VehicleRegistrationSummary
              error={registrationError}
              isSaving={isSavingVehicle}
              linkedVehicles={pendingBundleVehicles}
              onCancel={() => {
                setPendingVehicleRegistration(null);
                setRegistrationError("");
              }}
              onConfirm={() => void handleConfirmVehicleRegistration()}
              registration={pendingVehicleRegistration}
            />
          )}
          {registrationValidationError && (
            <div className="registration-error-backdrop">
              <section
                aria-labelledby="registration-error-title"
                aria-modal="true"
                className="registration-error-dialog"
                role="alertdialog"
              >
                <div className="registration-error-icon">
                  <Icon name="bell" size={18} />
                </div>
                <h2 id="registration-error-title">입력 내용을 확인해 주세요</h2>
                <p>{registrationValidationError}</p>
                <button
                  autoFocus
                  className="submit-button"
                  onClick={() => setRegistrationValidationError("")}
                  type="button"
                >
                  확인
                </button>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function VehicleFormSection({
  children,
  description,
  initiallyCollapsed,
  number,
  title,
  className = "",
}: {
  children: React.ReactNode;
  description: string;
  initiallyCollapsed: boolean;
  number: string;
  title: string;
  className?: string;
}) {
  const [isExpanded, setIsExpanded] = useState(!initiallyCollapsed);
  return (
    <section className={`form-card ${className}`}>
      <button
        aria-expanded={isExpanded}
        className={`section-heading vehicle-form-section-toggle${isExpanded ? " vehicle-form-section-toggle-expanded" : ""}`}
        onClick={() => setIsExpanded((current) => !current)}
        type="button"
      >
        <span className="section-number">{number}</span>
        <span className="vehicle-form-section-copy">
          <span
            aria-level={2}
            className="vehicle-form-section-title"
            role="heading"
          >
            {title}
          </span>
          <span className="vehicle-form-section-description">
            {description}
          </span>
        </span>
        <span className="vehicle-form-section-chevron">
          <Icon name="chevron" size={16} />
        </span>
      </button>
      {isExpanded && children}
    </section>
  );
}

function WashMemoDisplay({
  dateLabel,
  label,
  memo,
  onEdit,
}: {
  dateLabel: string;
  label: string;
  memo: string;
  onEdit: () => void;
}) {
  const hasMemo = Boolean(memo.trim());
  return (
    <div className="wash-memo-display">
      <strong className="wash-memo-label">{label}</strong>
      <span className="wash-memo-text">
        {hasMemo ? memo : "입력된 내용 없음"}
      </span>
      <button
        aria-label={`${dateLabel} ${label} ${hasMemo ? "수정" : "입력"}`}
        className="wash-memo-edit"
        onClick={onEdit}
        type="button"
      >
        {hasMemo ? "수정" : "입력"}
      </button>
    </div>
  );
}

function VehicleEditSchedulePanel({
  vehicle,
  isActive,
  vehicleScheduleHorizon,
  vehicleWashRecords,
  vehiclePostponements,
  vehicleWashMemos,
  vehicleWashReschedules,
  vehicleWashCancellations,
  vehicleWashAdditions,
  vehicleWashServiceOverrides,
  onVehicleScheduleCancel,
  onVehicleWashReschedule,
  onVehicleWashServiceOverrideChange,
  onVehicleScheduleAdd,
  onVehicleSchedulePeriodExtend,
  onVehicleWashStatusChange,
  onVehicleWashPostpone,
  onVehicleWashSpecialNoteChange,
}: {
  vehicle: Vehicle;
  isActive: boolean;
  vehicleScheduleHorizon: VehicleScheduleHorizon | undefined;
  vehicleWashRecords: VehicleWashRecord[];
  vehiclePostponements: VehiclePostponementRecord[];
  vehicleWashMemos: VehicleWashMemo[];
  vehicleWashReschedules: VehicleWashReschedule[];
  vehicleWashCancellations: VehicleWashCancellation[];
  vehicleWashAdditions: VehicleWashAddition[];
  vehicleWashServiceOverrides: VehicleWashServiceOverride[];
  onVehicleScheduleCancel: (
    vehicleId: string,
    scheduledDate: string,
  ) => Promise<VehicleWashCancellation>;
  onVehicleWashReschedule: (
    vehicleId: string,
    scheduledDate: string,
    rescheduledDate: string,
  ) => Promise<VehicleWashReschedule>;
  onVehicleWashServiceOverrideChange: (
    vehicleId: string,
    date: string,
    service: VehicleWashServiceOverride["service"],
  ) => Promise<VehicleWashServiceOverride>;
  onVehicleScheduleAdd: (
    vehicleId: string,
    date: string,
  ) => Promise<VehicleWashAddition>;
  onVehicleSchedulePeriodExtend: (
    vehicleId: string,
  ) => Promise<VehicleScheduleHorizon>;
  onVehicleWashStatusChange: (
    vehicleId: string,
    date: string,
    status: VehicleWashStatus,
    memo?: string,
  ) => Promise<VehicleWashStatusResult>;
  onVehicleWashPostpone: (
    vehicleId: string,
    scheduledDate: string,
    rescheduledDate: string,
    status: VehiclePostponementStatus | null,
    memo: string,
  ) => Promise<void>;
  onVehicleWashSpecialNoteChange: (
    vehicleId: string,
    date: string,
    specialNote: string,
  ) => Promise<VehicleWashMemo>;
}) {
  const [scheduleAddDate, setScheduleAddDate] = useState("");
  const [scheduleDateRange, setScheduleDateRange] = useState(() =>
    defaultVehicleScheduleDateRange(vehicle.startDate),
  );
  const [scheduleDateRangeDraft, setScheduleDateRangeDraft] = useState(() =>
    defaultVehicleScheduleDateRange(vehicle.startDate),
  );
  useEffect(() => {
    const defaultRange = defaultVehicleScheduleDateRange(vehicle.startDate);
    setScheduleDateRange(defaultRange);
    setScheduleDateRangeDraft(defaultRange);
  }, [vehicle.id, vehicle.startDate]);
  const [visibleScheduleMonth, setVisibleScheduleMonth] = useState(() =>
    localDateString(new Date()).slice(0, 7),
  );
  const [selectedScheduleDate, setSelectedScheduleDate] = useState(() =>
    localDateString(new Date()),
  );
  const [scheduleDateDrafts, setScheduleDateDrafts] = useState<
    Record<string, string>
  >({});
  const [pendingScheduleKey, setPendingScheduleKey] = useState<string | null>(
    null,
  );
  const [pendingStatusKey, setPendingStatusKey] = useState<string | null>(
    null,
  );
  const [pendingAction, setPendingAction] = useState<
    "add" | "extend" | null
  >(null);
  const [postponementDate, setPostponementDate] = useState<string | null>(null);
  const [scheduleMemoKind, setScheduleMemoKind] =
    useState<"postponement" | "special-note">("postponement");
  const [postponementStatus, setPostponementStatus] =
    useState<VehiclePostponementStatus>("postponed");
  const [postponementDateDraft, setPostponementDateDraft] = useState("");
  const [postponementMemoDraft, setPostponementMemoDraft] = useState("");
  const [postponementMemoError, setPostponementMemoError] = useState("");
  const [isSavingPostponementMemo, setIsSavingPostponementMemo] =
    useState(false);
  const [managementPeriodErrorReads, setManagementPeriodErrorReads] =
    useState(loadManagementPeriodErrorReads);
  const [notice, setNotice] = useState(managementPeriodErrorReads.error);
  const [noticeType, setNoticeType] = useState<"success" | "error">(
    managementPeriodErrorReads.error ? "error" : "success",
  );
  const todayDate = localDateString(new Date());
  const dateRange = scheduleDateRange;
  const isScheduleDateRangeValid =
    Boolean(scheduleDateRangeDraft.startDate && scheduleDateRangeDraft.endDate) &&
    scheduleDateRangeDraft.startDate <= scheduleDateRangeDraft.endDate;
  const startTimestamp = new Date(
    `${dateRange.startDate}T00:00:00.000Z`,
  ).getTime();
  const endTimestamp = new Date(
    `${dateRange.endDate}T00:00:00.000Z`,
  ).getTime();
  const scheduleThroughDate = effectiveVehicleScheduleHorizon(
    vehicle,
    vehicleScheduleHorizon,
  ).throughDate;
  const reschedules = vehicleWashReschedules.filter(
    (item) => item.vehicleId === vehicle.id,
  );
  const cancellations = vehicleWashCancellations.filter(
    (item) => item.vehicleId === vehicle.id,
  );
  const additions = vehicleWashAdditions.filter(
    (item) => item.vehicleId === vehicle.id,
  );
  const serviceOverrides = vehicleWashServiceOverrides.filter(
    (item) => item.vehicleId === vehicle.id,
  );
  const allVehicleRecords = vehicleWashRecords.filter(
    (item) => item.vehicleId === vehicle.id,
  );
  const allVehiclePostponements = vehiclePostponements.filter(
    (item) => item.vehicleId === vehicle.id,
  );
  const allVehicleMemos = vehicleWashMemos.filter(
    (item) => item.vehicleId === vehicle.id,
  );
  const latestScheduleDate = [
    scheduleThroughDate,
    ...reschedules.map((item) => item.rescheduledDate),
    ...additions.map((item) => item.date),
    ...allVehicleRecords.map((item) => item.date),
    ...allVehiclePostponements.map((item) => item.date),
    ...allVehicleMemos.map((item) => item.date),
  ].reduce((latest, date) => (date > latest ? date : latest), "");
  const firstCalendarDate = [
    vehicle.startDate,
    ...reschedules.map((item) => item.rescheduledDate),
    ...additions.map((item) => item.date),
    ...allVehicleRecords.map((item) => item.date),
    ...allVehiclePostponements.map((item) => item.date),
    ...allVehicleMemos.map((item) => item.date),
  ].reduce(
    (earliest, date) => (date < earliest ? date : earliest),
    vehicle.startDate,
  );
  const calendarEndDate = latestScheduleDate || firstCalendarDate;
  const calendarStartTimestamp = new Date(
    `${firstCalendarDate}T00:00:00.000Z`,
  ).getTime();
  const calendarEndTimestamp = new Date(
    `${calendarEndDate}T00:00:00.000Z`,
  ).getTime();
  const records = allVehicleRecords.filter(
    (item) =>
      item.date >= dateRange.startDate &&
      item.date <= dateRange.endDate,
  );
  const postponements = allVehiclePostponements.filter(
    (item) =>
      item.date >= dateRange.startDate &&
      item.date <= dateRange.endDate,
  );
  const memos = allVehicleMemos.filter(
    (item) =>
      item.date >= dateRange.startDate &&
      item.date <= dateRange.endDate,
  );
  const completedDates = new Set([
    ...records.map((item) => item.date),
    ...postponements
      .filter((item) => item.status === "postponed_completed")
      .map((item) => item.date),
  ]);
  const postponementsByDate = new Map(
    postponements.map((item) => [item.date, item]),
  );
  const memosByDate = new Map(memos.map((item) => [item.date, item]));
  const dates = new Set([
    ...records.map((item) => item.date),
    ...postponements.map((item) => item.date),
    ...memos.map((item) => item.date),
  ]);
  const scheduledVehicle = isActive ? vehicle : { ...vehicle, isActive: false };
  for (
    let timestamp = startTimestamp;
    timestamp <= endTimestamp;
    timestamp += 24 * 60 * 60 * 1000
  ) {
    const date = new Date(timestamp).toISOString().slice(0, 10);
    if (
      isVehicleScheduledOnDate(
        scheduledVehicle,
        date,
        reschedules,
        scheduleThroughDate,
        cancellations,
        additions,
      )
    ) {
      dates.add(date);
    }
  }
  const entries = [...dates]
    .filter(
      (date) =>
        date >= dateRange.startDate && date <= dateRange.endDate,
    )
    .sort()
    .map((date) => {
      const isScheduled = isVehicleScheduledOnDate(
        scheduledVehicle,
        date,
        reschedules,
        scheduleThroughDate,
        cancellations,
        additions,
      );
      const isCompleted = completedDates.has(date);
      const postponement = postponementsByDate.get(date);
      const reschedule = reschedules.find(
        (item) => item.rescheduledDate === date,
      );
      const status: VehicleWashStatus =
        postponement?.status === "postponed_completed"
          ? "postponed_completed"
          : isCompleted
            ? "completed"
            : postponement
              ? "postponed"
              : "scheduled";
      const service = getVehicleWashServiceOnDate(
        scheduledVehicle,
        date,
        reschedules,
        scheduleThroughDate,
        cancellations,
        additions,
        serviceOverrides,
      );
      const canChangeService =
        isScheduled && vehicle.service !== "premium";
      const memo = memosByDate.get(date);
      return {
        canChangeService,
        canDelete: isScheduled,
        canReschedule: isScheduled,
        date,
        isScheduled,
        service,
        memo: vehicleWashMemoText(memo),
        scheduledDate: reschedule?.scheduledDate ?? date,
        status,
      };
    });
  const managementPeriodErrors = new Map<string, string>();
  if (vehicle.isRandomSchedule !== true) {
    const visiblePeriodEnds = new Set(
      entries
        .filter((entry) => entry.isScheduled)
        .map((entry) =>
          getManagementPeriodRange(vehicle, entry.date)?.endDate,
        )
        .filter((endDate): endDate is string => Boolean(endDate)),
    );
    for (const periodEndDate of visiblePeriodEnds) {
      const period = getManagementPeriodRange(vehicle, periodEndDate);
      if (!period) continue;
      const scheduledDates: string[] = [];
      for (
        let timestamp = new Date(
          `${period.startDate}T00:00:00.000Z`,
        ).getTime();
        timestamp <=
        new Date(`${period.endDate}T00:00:00.000Z`).getTime();
        timestamp += 24 * 60 * 60 * 1000
      ) {
        const date = new Date(timestamp).toISOString().slice(0, 10);
        if (
          isVehicleScheduledOnDate(
            scheduledVehicle,
            date,
            reschedules,
            scheduleThroughDate,
            cancellations,
            additions,
          )
        ) {
          scheduledDates.push(date);
        }
      }
      if (!scheduledDates.length) continue;

      const countServices = (serviceOverridesForPeriod: VehicleWashServiceOverride[]) =>
        scheduledDates.reduce(
          (counts, date) => {
            const service = getVehicleWashServiceOnDate(
              scheduledVehicle,
              date,
              reschedules,
              scheduleThroughDate,
              cancellations,
              additions,
              serviceOverridesForPeriod,
            );
            if (service !== "interior") counts.exterior += 1;
            if (service === "inside-out" || service === "interior") {
              counts.interior += 1;
            }
            return counts;
          },
          { exterior: 0, interior: 0 },
        );
      const expectedCounts = countServices([]);
      const actualCounts = countServices(serviceOverrides);
      if (
        actualCounts.exterior !== expectedCounts.exterior ||
        actualCounts.interior !== expectedCounts.interior
      ) {
        managementPeriodErrors.set(
          scheduledDates[scheduledDates.length - 1],
          `관리 주기 세차 횟수가 설정과 다릅니다. 외부 ${actualCounts.exterior}회(기준 ${expectedCounts.exterior}회), 내부 ${actualCounts.interior}회(기준 ${expectedCounts.interior}회)입니다.`,
        );
      }
    }
  }
  function acknowledgeManagementPeriodError(date: string, message: string) {
    const key = JSON.stringify([vehicle.id, date, message]);
    const keys = new Set(managementPeriodErrorReads.keys);
    keys.add(key);
    try {
      window.localStorage.setItem(
        MANAGEMENT_PERIOD_ERROR_READS_KEY,
        JSON.stringify([...keys]),
      );
    } catch (error) {
      setNotice(
        errorMessage(
          error,
          "관리 주기 경고 읽음 상태를 저장하지 못했습니다.",
        ),
      );
      setNoticeType("error");
      return;
    }
    setManagementPeriodErrorReads({ keys, error: "" });
  }
  const scheduleMemoEntry = entries.find(
    (entry) => entry.date === postponementDate,
  );
  const isEditingScheduleMemo =
    scheduleMemoKind === "special-note"
      ? Boolean(scheduleMemoEntry?.memo.trim())
      : scheduleMemoEntry?.status === "postponed" ||
        scheduleMemoEntry?.status === "postponed_completed";
  const calendarMonthDate = new Date(
    `${visibleScheduleMonth}-01T00:00:00.000Z`,
  );
  const calendarYear = calendarMonthDate.getUTCFullYear();
  const calendarMonth = calendarMonthDate.getUTCMonth();
  const calendarDayCount = new Date(
    Date.UTC(calendarYear, calendarMonth + 1, 0),
  ).getUTCDate();
  const calendarStartOffset = calendarMonthDate.getUTCDay();
  const calendarCellCount =
    Math.ceil((calendarStartOffset + calendarDayCount) / 7) * 7;
  const calendarDates = new Set([
    ...allVehicleRecords.map((item) => item.date),
    ...allVehiclePostponements.map((item) => item.date),
    ...allVehicleMemos.map((item) => item.date),
  ]);
  for (
    let timestamp = calendarStartTimestamp;
    timestamp <= calendarEndTimestamp;
    timestamp += 24 * 60 * 60 * 1000
  ) {
    const date = new Date(timestamp).toISOString().slice(0, 10);
    if (
      isVehicleScheduledOnDate(
        scheduledVehicle,
        date,
        reschedules,
        scheduleThroughDate,
        cancellations,
        additions,
      )
    ) {
      calendarDates.add(date);
    }
  }
  const calendarCompletedDates = new Set([
    ...allVehicleRecords.map((item) => item.date),
    ...allVehiclePostponements
      .filter((item) => item.status === "postponed_completed")
      .map((item) => item.date),
  ]);
  const calendarPostponementsByDate = new Map(
    allVehiclePostponements.map((item) => [item.date, item]),
  );
  const calendarEntryByDate = new Map<
    string,
    { date: string; status: VehicleWashStatus }
  >();
  for (const date of calendarDates) {
    const postponement = calendarPostponementsByDate.get(date);
    const status: VehicleWashStatus =
      postponement?.status === "postponed_completed"
        ? "postponed_completed"
        : calendarCompletedDates.has(date)
          ? "completed"
          : postponement
            ? "postponed"
            : "scheduled";
    calendarEntryByDate.set(date, { date, status });
  }
  const firstCalendarMonth = firstCalendarDate.slice(0, 7);
  const lastCalendarMonth = calendarEndDate.slice(0, 7);
  useEffect(() => {
    setVisibleScheduleMonth((currentMonth) =>
      currentMonth < firstCalendarMonth
        ? firstCalendarMonth
        : currentMonth > lastCalendarMonth
          ? lastCalendarMonth
          : currentMonth,
    );
  }, [firstCalendarMonth, lastCalendarMonth]);
  const canExtendSchedulePeriod =
    isActive &&
    vehicle.isRandomSchedule !== true &&
    Boolean(scheduleThroughDate);
  const weekdaySummary =
    vehicle.washFrequency === "monthly"
      ? `매월 ${vehicle.monthlyDay ?? Number(vehicle.startDate.slice(8, 10))}일`
      : vehicle.weekdays.length
        ? sortWeekdaysSundayFirst(vehicle.weekdays).map((day) => `${day}요일`).join(", ")
        : "요일 미설정";
  const scheduleSummary =
    vehicle.isRandomSchedule === true
      ? "랜덤 세차 · 일정 건별 관리"
      : [
          washFrequencyLabel(vehicle.washFrequency),
          weekdaySummary,
          managementPeriodLabel(vehicle.managementPeriod),
        ].join(" · ");

  function shiftVisibleScheduleMonth(months: number) {
    const nextMonth = new Date(
      Date.UTC(calendarYear, calendarMonth + months, 1),
    )
      .toISOString()
      .slice(0, 7);
    if (nextMonth >= firstCalendarMonth && nextMonth <= lastCalendarMonth) {
      setVisibleScheduleMonth(nextMonth);
    }
  }

  function applyScheduleDateRange() {
    if (!isScheduleDateRangeValid) return;
    setScheduleDateRange(scheduleDateRangeDraft);
  }

  async function changeScheduleDate(
    entry: (typeof entries)[number],
    rescheduledDate: string,
  ): Promise<boolean> {
    if (
      !entry.canReschedule ||
      !rescheduledDate ||
      rescheduledDate === entry.date
    ) {
      return false;
    }
    const pendingKey = `${vehicle.id}:${entry.scheduledDate}`;
    setPendingScheduleKey(pendingKey);
    setNotice("");
    try {
      if (rescheduledDate > entry.date) {
        await onVehicleWashPostpone(
          vehicle.id,
          entry.scheduledDate,
          rescheduledDate,
          null,
          entry.memo,
        );
      } else {
        await onVehicleWashReschedule(
          vehicle.id,
          entry.scheduledDate,
          rescheduledDate,
        );
      }
      setNotice(
        rescheduledDate === entry.scheduledDate
          ? "세차 일정을 원래 날짜로 되돌렸습니다."
          : rescheduledDate > entry.date
            ? "세차 일정을 연기했습니다."
            : "세차 일정을 변경했습니다.",
      );
      setNoticeType("success");
      return true;
    } catch (error) {
      setNotice(errorMessage(error, "세차 일정을 변경하지 못했습니다."));
      setNoticeType("error");
      return false;
    } finally {
      setPendingScheduleKey(null);
    }
  }

  async function saveScheduleDateDraft(entry: (typeof entries)[number]) {
    const selectedDate = scheduleDateDrafts[entry.date] ?? entry.date;
    if (!(await changeScheduleDate(entry, selectedDate))) return;
    setScheduleDateDrafts((current) => {
      const next = { ...current };
      delete next[entry.date];
      return next;
    });
  }

  async function changeScheduleService(
    entry: (typeof entries)[number],
    service: VehicleWashServiceOverride["service"],
  ) {
    if (!entry.canChangeService || entry.service === service) return;
    setPendingScheduleKey(`${vehicle.id}:${entry.scheduledDate}`);
    setNotice("");
    try {
      await onVehicleWashServiceOverrideChange(vehicle.id, entry.date, service);
      setNotice(
        `${formatScheduleDate(entry.date)} 세차 종류를 ${serviceLabel(service)}(으)로 변경했습니다.`,
      );
      setNoticeType("success");
    } catch (error) {
      setNotice(errorMessage(error, "세차 종류를 저장하지 못했습니다."));
      setNoticeType("error");
    } finally {
      setPendingScheduleKey(null);
    }
  }

  async function deleteSchedule(entry: (typeof entries)[number]) {
    if (!entry.canDelete) return;
    if (
      !window.confirm(
        `${formatScheduleDate(entry.date)} 세차 일정과 완료 기록을 삭제할까요? 삭제 후에는 복구할 수 없습니다.`,
      )
    ) {
      return;
    }
    const pendingKey = `${vehicle.id}:${entry.scheduledDate}`;
    setPendingScheduleKey(pendingKey);
    setNotice("");
    try {
      await onVehicleScheduleCancel(vehicle.id, entry.scheduledDate);
      setNotice("세차 일정을 삭제했습니다.");
      setNoticeType("success");
    } catch (error) {
      setNotice(errorMessage(error, "세차 일정을 삭제하지 못했습니다."));
      setNoticeType("error");
    } finally {
      setPendingScheduleKey(null);
    }
  }

  async function saveScheduleStatus(
    date: string,
    status: VehicleWashStatus,
    memo?: string,
  ): Promise<string | null> {
    setPendingStatusKey(`${vehicle.id}:${date}`);
    setNotice("");
    try {
      await onVehicleWashStatusChange(vehicle.id, date, status, memo);
      setNotice(`${vehicleWashStatusLabel(status)} 상태로 변경했습니다.`);
      setNoticeType("success");
      return null;
    } catch (error) {
      const message = errorMessage(error, "세차 상태를 저장하지 못했습니다.");
      setNotice(message);
      setNoticeType("error");
      return message;
    } finally {
      setPendingStatusKey(null);
    }
  }

  function selectScheduleStatus(
    entry: (typeof entries)[number],
    status: VehicleWashStatus,
  ) {
    if (status === "postponed") {
      openScheduleMemo(entry, "postponement");
      return;
    }
    void saveScheduleStatus(entry.date, status);
  }

  function openScheduleMemo(
    entry: (typeof entries)[number],
    kind: "postponement" | "special-note",
  ) {
    setScheduleMemoKind(kind);
    if (kind === "postponement") {
      setPostponementStatus(
        entry.status === "postponed_completed"
          ? "postponed_completed"
          : "postponed",
      );
      setPostponementDateDraft(entry.date);
    }
    setPostponementDate(entry.date);
    setPostponementMemoDraft(
      entry.memo,
    );
    setPostponementMemoError("");
  }

  async function savePostponementMemo() {
    if (!postponementDate) return;
    setIsSavingPostponementMemo(true);
    setPostponementMemoError("");
    if (scheduleMemoKind === "special-note") {
      try {
        await onVehicleWashSpecialNoteChange(
          vehicle.id,
          postponementDate,
          postponementMemoDraft,
        );
        setNotice(
          isEditingScheduleMemo
            ? "특이 사항을 수정했습니다."
            : "특이 사항을 저장했습니다.",
        );
        setNoticeType("success");
        setPostponementDate(null);
      } catch (error) {
        setPostponementMemoError(
          errorMessage(error, "특이 사항을 저장하지 못했습니다."),
        );
      } finally {
        setIsSavingPostponementMemo(false);
      }
      return;
    }
    try {
      await onVehicleWashPostpone(
        vehicle.id,
        scheduleMemoEntry?.scheduledDate ?? postponementDate,
        postponementDateDraft,
        postponementStatus,
        postponementMemoDraft,
      );
      if (postponementDateDraft !== postponementDate) {
        const updatedRange = {
          startDate:
            scheduleDateRange.startDate > postponementDateDraft
              ? postponementDateDraft
              : scheduleDateRange.startDate,
          endDate:
            scheduleDateRange.endDate < postponementDateDraft
              ? postponementDateDraft
              : scheduleDateRange.endDate,
        };
        setSelectedScheduleDate(postponementDateDraft);
        setVisibleScheduleMonth(postponementDateDraft.slice(0, 7));
        setScheduleDateRange(updatedRange);
        setScheduleDateRangeDraft(updatedRange);
      }
      setPostponementDate(null);
      setNotice(
        `${formatScheduleDate(postponementDateDraft)}로 세차 일정을 연기했습니다.`,
      );
      setNoticeType("success");
    } catch (error) {
      setPostponementMemoError(
        errorMessage(error, "세차 일정을 연기하지 못했습니다."),
      );
    } finally {
      setIsSavingPostponementMemo(false);
    }
  }

  async function addSchedule() {
    if (!scheduleAddDate) {
      setNotice("추가할 세차 날짜를 선택해 주세요.");
      setNoticeType("error");
      return;
    }
    setPendingAction("add");
    setNotice("");
    try {
      const saved = await onVehicleScheduleAdd(vehicle.id, scheduleAddDate);
      setScheduleAddDate("");
      setNotice(
        `${formatScheduleDate(saved.date)}에 세차 일정을 추가했습니다.`,
      );
      setNoticeType("success");
    } catch (error) {
      setNotice(errorMessage(error, "세차 일정을 추가하지 못했습니다."));
      setNoticeType("error");
    } finally {
      setPendingAction(null);
    }
  }

  async function extendSchedulePeriod() {
    if (!canExtendSchedulePeriod) return;
    setPendingAction("extend");
    setNotice("");
    try {
      const saved = await onVehicleSchedulePeriodExtend(vehicle.id);
      const nextRange = {
        startDate:
          scheduleDateRange.startDate > saved.throughDate
            ? saved.throughDate
            : scheduleDateRange.startDate,
        endDate: saved.throughDate,
      };
      setScheduleDateRange(nextRange);
      setScheduleDateRangeDraft(nextRange);
      setNotice(
        `다음 관리 주기 일정을 ${formatScheduleDate(saved.throughDate)}까지 추가했습니다.`,
      );
      setNoticeType("success");
    } catch (error) {
      setNotice(
        errorMessage(error, "다음 관리 주기 일정을 추가하지 못했습니다."),
      );
      setNoticeType("error");
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <section className="form-card vehicle-edit-schedule-card">
      <div className="vehicle-edit-schedule-heading">
        <div>
          <h2 className="vehicle-edit-schedule-title">일자별 세차 일정</h2>
          <p className="vehicle-edit-schedule-summary">{scheduleSummary}</p>
          <p className="vehicle-edit-schedule-range">
            {`${formatScheduleDate(dateRange.startDate)} ~ ${formatScheduleDate(dateRange.endDate)} 기간의 일정입니다.`}
          </p>
        </div>
        <span className="vehicle-edit-schedule-plate">
          <span>{vehicle.apartmentName}</span>
          <strong>{formatVehiclePlate(vehicle.plate)}</strong>
        </span>
      </div>
      {notice && (
        <div
          className={`notice notice-${noticeType}`}
          role={noticeType === "error" ? "alert" : "status"}
        >
          {notice}
        </div>
      )}
      <div className="vehicle-edit-schedule-overview">
        <section
          aria-label="세차 일정 달력"
          className="vehicle-edit-schedule-calendar"
        >
          <div className="vehicle-edit-schedule-calendar-heading">
            <button
              aria-label="이전 달"
              disabled={visibleScheduleMonth <= firstCalendarMonth}
              onClick={() => shiftVisibleScheduleMonth(-1)}
              type="button"
            >
              ‹
            </button>
            <h3>
              {new Intl.DateTimeFormat("ko-KR", {
                month: "long",
                timeZone: "UTC",
                year: "numeric",
              }).format(calendarMonthDate)}
            </h3>
            <button
              aria-label="다음 달"
              disabled={visibleScheduleMonth >= lastCalendarMonth}
              onClick={() => shiftVisibleScheduleMonth(1)}
              type="button"
            >
              ›
            </button>
          </div>
          <div className="vehicle-edit-schedule-calendar-grid">
            {CALENDAR_WEEKDAYS.map((weekday) => (
              <span
                className="vehicle-edit-schedule-calendar-weekday"
                key={weekday.short}
              >
                {weekday.short}
              </span>
            ))}
            {Array.from({ length: calendarCellCount }, (_, index) => {
              const day = index - calendarStartOffset + 1;
              if (day < 1 || day > calendarDayCount) {
                return (
                  <span
                    aria-hidden="true"
                    className="vehicle-edit-schedule-calendar-empty"
                    key={`empty-${index}`}
                  />
                );
              }
              const date = `${visibleScheduleMonth}-${String(day).padStart(2, "0")}`;
              const entry = calendarEntryByDate.get(date);
              return (
                <button
                  aria-label={`${formatScheduleDate(date)}${entry ? `, ${vehicleWashStatusLabel(entry.status)}` : ""}`}
                  aria-pressed={selectedScheduleDate === date}
                  className={[
                    "vehicle-edit-schedule-calendar-day",
                    entry
                      ? `vehicle-edit-schedule-calendar-day-${entry.status}`
                      : "",
                    selectedScheduleDate === date
                      ? "vehicle-edit-schedule-calendar-day-selected"
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  key={date}
                  onClick={() => setSelectedScheduleDate(date)}
                  type="button"
                >
                  <span>{day}</span>
                  {entry && (
                    <span
                      aria-hidden="true"
                      className="vehicle-edit-schedule-calendar-marker"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </section>
        <div className="vehicle-edit-schedule-list-panel">
          <div className="vehicle-edit-schedule-list-tools">
            <h3>전체 일정</h3>
            <div className="vehicle-edit-schedule-range-controls">
              <label>
                <span>조회 시작일</span>
                <input
                  aria-label="일정 조회 시작일"
                  max={scheduleDateRangeDraft.endDate || undefined}
                  onChange={(event) =>
                    setScheduleDateRangeDraft((current) => ({
                      ...current,
                      startDate: event.target.value,
                    }))
                  }
                  type="date"
                  value={scheduleDateRangeDraft.startDate}
                />
              </label>
              <label>
                <span>조회 종료일</span>
                <input
                  aria-label="일정 조회 종료일"
                  min={scheduleDateRangeDraft.startDate || undefined}
                  onChange={(event) =>
                    setScheduleDateRangeDraft((current) => ({
                      ...current,
                      endDate: event.target.value,
                    }))
                  }
                  type="date"
                  value={scheduleDateRangeDraft.endDate}
                />
              </label>
              <button
                className="vehicle-edit-schedule-range-apply"
                disabled={!isScheduleDateRangeValid}
                onClick={applyScheduleDateRange}
                type="button"
              >
                기간 적용
              </button>
            </div>
            {!isScheduleDateRangeValid && (
              <p className="vehicle-edit-schedule-range-error">
                시작일과 종료일을 올바르게 선택해 주세요.
              </p>
            )}
            <div className="vehicle-edit-schedule-actions">
              {vehicle.isRandomSchedule !== true && (
                <button
                  className="vehicle-edit-schedule-extend"
                  disabled={!canExtendSchedulePeriod || pendingAction !== null}
                  onClick={() => void extendSchedulePeriod()}
                  type="button"
                >
                  {pendingAction === "extend"
                    ? "추가 중..."
                    : "다음 관리 주기 일정 추가"}
                </button>
              )}
              <label>
                <span>세차 일정 한 건 추가</span>
                <input
                  aria-label="추가할 세차 일정 날짜"
                  disabled={!isActive || pendingAction !== null}
                  onChange={(event) => setScheduleAddDate(event.target.value)}
                  type="date"
                  value={scheduleAddDate}
                />
              </label>
              <button
                className="vehicle-edit-schedule-add"
                disabled={
                  !isActive || !scheduleAddDate || pendingAction !== null
                }
                onClick={() => void addSchedule()}
                type="button"
              >
                {pendingAction === "add" ? "추가 중..." : "일정 추가"}
              </button>
            </div>
          </div>
          <div className="vehicle-edit-schedule-list">
            {entries.length ? (
              <div className="vehicle-edit-schedule-month-entries">
                {entries.map((entry, index) => {
                  const pendingKey = `${vehicle.id}:${entry.scheduledDate}`;
                  const isPending = pendingScheduleKey === pendingKey;
                  const isFutureDate = entry.date > todayDate;
                  const scheduleDateDraft = scheduleDateDrafts[entry.date];
                  const periodEndDate =
                    vehicle.isRandomSchedule === true
                      ? null
                      : getManagementPeriodEndDate(vehicle, entry.date);
                  const previousPeriodEndDate =
                    index === 0 || vehicle.isRandomSchedule === true
                      ? null
                      : getManagementPeriodEndDate(
                          vehicle,
                          entries[index - 1].date,
                        );
                  const startsManagementPeriod =
                    index > 0 &&
                    periodEndDate !== previousPeriodEndDate;
                  const managementPeriodError =
                    managementPeriodErrors.get(entry.date);
                  const managementPeriodErrorReadKey =
                    managementPeriodError === undefined
                      ? ""
                      : JSON.stringify([
                          vehicle.id,
                          entry.date,
                          managementPeriodError,
                        ]);
                  return (
                    <div className="vehicle-edit-schedule-entry-group" key={entry.date}>
                      <div
                        className={`vehicle-edit-schedule-entry${startsManagementPeriod ? " vehicle-edit-schedule-entry-period-start" : ""}${entry.date === selectedScheduleDate ? " vehicle-edit-schedule-entry-selected" : ""}`}
                      >
                        <div className="vehicle-edit-schedule-date-control">
                          <label className="vehicle-edit-schedule-date">
                            <span className="visually-hidden">
                              {formatScheduleDate(entry.date)} 일정 날짜 수정
                            </span>
                            <input
                              aria-label={`${formatScheduleDate(entry.date)} 일정 날짜 수정`}
                              disabled={
                                !entry.canReschedule ||
                                pendingScheduleKey !== null
                              }
                              onChange={(event) => {
                                const selectedDate =
                                  event.currentTarget.value;
                                setScheduleDateDrafts((current) => ({
                                  ...current,
                                  [entry.date]: selectedDate,
                                }));
                              }}
                              type="date"
                              value={
                                entry.canReschedule
                                  ? scheduleDateDraft ?? entry.date
                                  : entry.date
                              }
                            />
                          </label>
                          {entry.canReschedule &&
                            scheduleDateDraft &&
                            scheduleDateDraft !== entry.date && (
                              <button
                                aria-label={`${formatScheduleDate(entry.date)} 변경한 일정 날짜 저장`}
                                className="vehicle-edit-schedule-date-apply"
                                disabled={pendingScheduleKey !== null}
                                onClick={() =>
                                  void saveScheduleDateDraft(entry)
                                }
                                type="button"
                              >
                                변경
                              </button>
                            )}
                        </div>
                        <select
                          aria-label={`${formatScheduleDate(entry.date)} 세차 종류`}
                          className={`vehicle-edit-schedule-service-select vehicle-edit-schedule-service-${entry.service}`}
                          disabled={
                            !entry.canChangeService ||
                            pendingScheduleKey !== null
                          }
                          onChange={(event) => {
                            if (
                              event.target.value === "standard" ||
                              event.target.value === "interior" ||
                              event.target.value === "inside-out" ||
                              event.target.value === "simple"
                            ) {
                              void changeScheduleService(
                                entry,
                                event.target.value,
                              );
                            }
                          }}
                          value={entry.service}
                        >
                          <option value="standard">외부</option>
                          <option value="inside-out">외부+내부</option>
                          <option value="interior">내부만</option>
                          <option value="simple">간편</option>
                        </select>
                        <select
                          aria-label={`${formatScheduleDate(entry.date)} 세차 상태`}
                          className={`schedule-detail-entry-status-select schedule-detail-status-select-${entry.status}`}
                          disabled={pendingStatusKey !== null}
                          onChange={(event) => {
                            if (isVehicleWashStatus(event.target.value)) {
                              selectScheduleStatus(entry, event.target.value);
                            }
                          }}
                          value={
                            entry.status === "postponed_completed"
                              ? "completed"
                              : entry.status
                          }
                        >
                          <option value="scheduled">세차 예정</option>
                          <option
                            disabled={
                              isFutureDate &&
                              entry.status !== "completed" &&
                              entry.status !== "postponed_completed"
                            }
                            value="completed"
                          >
                            세차 완료
                          </option>
                          <option value="postponed">일정 연기</option>
                        </select>
                        <WashMemoDisplay
                          dateLabel={formatScheduleDate(entry.date)}
                          label="특이 사항"
                          memo={entry.memo}
                          onEdit={() =>
                            openScheduleMemo(entry, "special-note")
                          }
                        />
                        <button
                          aria-label={`${formatScheduleDate(entry.date)} 세차 일정 삭제`}
                          className="vehicle-edit-schedule-delete"
                          disabled={!entry.canDelete || isPending}
                          onClick={() => void deleteSchedule(entry)}
                          title={
                            entry.canDelete
                              ? undefined
                              : "현재 활성 일정만 삭제할 수 있습니다."
                          }
                          type="button"
                        >
                          {isPending ? "처리 중..." : "일정 삭제"}
                        </button>
                      </div>
                      {managementPeriodError &&
                        !managementPeriodErrorReads.keys.has(
                          managementPeriodErrorReadKey,
                        ) && (
                          <div
                            className="vehicle-edit-schedule-period-error"
                            role="alert"
                          >
                            <span>{managementPeriodError}</span>
                            <button
                              onClick={() =>
                                acknowledgeManagementPeriodError(
                                  entry.date,
                                  managementPeriodError,
                                )
                              }
                              type="button"
                            >
                              읽음 확인
                            </button>
                          </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="vehicle-edit-schedule-empty">
                표시할 세차 일정이 없습니다.
              </p>
            )}
          </div>
        </div>
      </div>
      {postponementDate && (
        <div
          className="vehicle-summary-backdrop postponement-memo-backdrop"
          onClick={() => {
            if (!isSavingPostponementMemo) setPostponementDate(null);
          }}
        >
          <section
            aria-labelledby="vehicle-edit-postponement-memo-title"
            aria-modal="true"
            className="vehicle-summary-dialog schedule-add-dialog"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <header className="vehicle-summary-header">
              <div>
                <span className="eyebrow">
                  <span className="eyebrow-dot" /> 세차 일정
                </span>
                <h2 id="vehicle-edit-postponement-memo-title">
                  {scheduleMemoKind === "postponement"
                    ? "세차 일정 연기"
                    : "특이 사항"}
                </h2>
                <p>
                  {formatVehiclePlate(vehicle.plate)} · {formatScheduleDate(postponementDate)}
                </p>
              </div>
              <button
                aria-label="특이 사항 창 닫기"
                className="vehicle-summary-close"
                disabled={isSavingPostponementMemo}
                onClick={() => setPostponementDate(null)}
                type="button"
              >
                ×
              </button>
            </header>
            <form
              className="schedule-add-form postponement-memo-form"
              onSubmit={(event) => {
                event.preventDefault();
                void savePostponementMemo();
              }}
            >
              {scheduleMemoKind === "postponement" && (
                <label>
                  <span>연기할 날짜</span>
                  <input
                    aria-label="연기할 날짜"
                    autoFocus
                    disabled={isSavingPostponementMemo}
                    min={postponementDate ?? undefined}
                    onChange={(event) =>
                      setPostponementDateDraft(event.target.value)
                    }
                    type="date"
                    value={postponementDateDraft}
                  />
                </label>
              )}
              <label>
                <span>특이 사항</span>
                <textarea
                  autoFocus={scheduleMemoKind === "special-note"}
                  disabled={isSavingPostponementMemo}
                  maxLength={10001}
                  onChange={(event) =>
                    setPostponementMemoDraft(event.target.value)
                  }
                  placeholder="특이 사항을 입력하세요."
                  rows={4}
                  value={postponementMemoDraft}
                />
              </label>
              {postponementMemoError && (
                <div className="notice notice-error" role="alert">
                  {postponementMemoError}
                </div>
              )}
              <footer className="vehicle-summary-footer">
                <button
                  className="vehicle-summary-cancel"
                  disabled={isSavingPostponementMemo}
                  onClick={() => setPostponementDate(null)}
                  type="button"
                >
                  취소
                </button>
                <button
                  className="submit-button"
                  disabled={
                    isSavingPostponementMemo ||
                    (scheduleMemoKind === "postponement" &&
                      (!postponementDateDraft ||
                        postponementDateDraft < (postponementDate ?? "")))
                  }
                  type="submit"
                >
                  {isSavingPostponementMemo
                    ? "저장 중..."
                    : scheduleMemoKind === "special-note"
                      ? isEditingScheduleMemo
                        ? "특이 사항 저장"
                        : "특이 사항 입력"
                      : isEditingScheduleMemo
                        ? "특이 사항 저장"
                        : "일정 연기"}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}

function VehicleRegistrationSummary({
  error,
  isSaving,
  linkedVehicles,
  onCancel,
  onConfirm,
  registration,
}: {
  error: string;
  isSaving: boolean;
  linkedVehicles: Vehicle[];
  onCancel: () => void;
  onConfirm: () => void;
  registration: PendingVehicleRegistration;
}) {
  const vehicle = registration.vehicle;
  const payerVehicle = linkedVehicles.find(
    (item) => item.id === registration.linkedVehicleId,
  );
  const bundleVehicles = [...linkedVehicles, vehicle];
  const bundleCostVehicles = linkedVehicles.length
    ? bundleVehicles.filter((item) => item.isRandomSchedule !== true)
    : bundleVehicles;
  const bundleCosts = bundleCostVehicles.reduce(
    (total, item) => {
      const multiplier = managementPeriodCostMultiplier(
        item.managementPeriod,
        item.isRandomSchedule === true,
      );
      return {
        external: total.external + item.externalCost * multiplier,
        interior: total.interior + item.interiorCost * multiplier,
        discount: total.discount + item.discountCost * multiplier,
        vat: total.vat + vehicleVatCost(item),
      };
    },
    { external: 0, interior: 0, discount: 0, vat: 0 },
  );
  const bundleTotal =
    bundleCosts.external +
    bundleCosts.interior -
    bundleCosts.discount +
    bundleCosts.vat;

  return (
    <div className="vehicle-summary-backdrop">
      <section
        aria-labelledby="vehicle-summary-title"
        aria-modal="true"
        className="vehicle-summary-dialog"
        role="dialog"
      >
        <header className="vehicle-summary-header">
          <div>
            <span className="eyebrow"><span className="eyebrow-dot" /> 등록 전 확인</span>
            <h2 id="vehicle-summary-title">차량 정보를 확인해 주세요</h2>
            <p>내용을 확인한 뒤 등록을 확정해 주세요.</p>
          </div>
          <button
            aria-label="요약 창 닫기"
            className="vehicle-summary-close"
            disabled={isSaving}
            onClick={onCancel}
            type="button"
          >
            ×
          </button>
        </header>

        <div className="vehicle-summary-content">
          {registration.plateConflict && (
            <div className="vehicle-duplicate-warning-banner" role="alert">
              <strong>차량번호 중복 가능성</strong>
              <span>
                {vehiclePlateConflictMessage(
                  vehicle.plate,
                  registration.plateConflict,
                )}{" "}
                계속 등록하려면 아래 등록 확정을 눌러 주세요.
              </span>
            </div>
          )}
          <section className="vehicle-summary-section">
            <h3>차량 및 관리 정보</h3>
            <dl className="vehicle-summary-grid">
              <div>
                <dt>차량</dt>
                <dd>
                  <span className={vehiclePlateClassName(vehicle.plate)}>
                    {formatVehiclePlate(vehicle.plate)}
                  </span>{" "}
                  · {vehicle.model}
                  {vehicle.color ? ` · ${vehicle.color}` : ""}
                </dd>
              </div>
              <div>
                <dt>차량 크기</dt>
                <dd>{vehicleSizeLabel(vehicle.vehicleSize)}</dd>
              </div>
              <div>
                <dt>아파트 / 위치</dt>
                <dd>
                  {vehicle.apartmentName} {vehicle.apartmentBuilding}동
                  {vehicle.parkingFloor ? ` · ${vehicle.parkingFloor}` : ""}
                </dd>
              </div>
              <div>
                <dt>차주 연락처</dt>
                <dd>{formatPhoneNumber(vehicle.ownerPhone)}</dd>
              </div>
              <div>
                <dt>결제자 연락처</dt>
                <dd>
                  {formatPhoneNumber(vehicle.payerPhone)}
                  {payerVehicle
                    ? ` · 결제 차량 ${formatVehiclePlate(payerVehicle.plate)}`
                    : ""}
                </dd>
              </div>
              <div>
                <dt>세차 주기</dt>
                <dd>
                  {vehicle.isRandomSchedule === true
                    ? "랜덤 세차 · 일정 건별 등록"
                    : `${managementPeriodLabel(vehicle.managementPeriod)} · ${washFrequencyLabel(vehicle.washFrequency)} · ${vehicle.washFrequency === "monthly" ? `매월 ${vehicle.monthlyDay ?? Number(vehicle.startDate.slice(8, 10))}일` : sortWeekdaysSundayFirst(vehicle.weekdays).join(", ")}`}
                </dd>
              </div>
              <div>
                <dt>첫 세차 예정일</dt>
                <dd>
                  {formatDate(
                    vehicle.isRandomSchedule !== true &&
                    vehicle.washFrequency === "monthly"
                      ? adjustMonthlyWashDate(vehicle.startDate)
                      : vehicle.startDate,
                  )}
                </dd>
              </div>
              <div>
                <dt>세차 종류</dt>
                <dd>{vehicleServiceLabel(vehicle)}</dd>
              </div>
              <div>
                <dt>결제 수단 · 구분</dt>
                <dd>
                  {PAYMENT_METHODS.find(
                    (method) =>
                      method.value ===
                      (payerVehicle?.paymentMethod ?? vehicle.paymentMethod),
                  )?.label ?? "결제 차량에서 관리"}{" "}
                  ·{" "}
                  {BILLING_TIMINGS.find(
                    (timing) =>
                      timing.value ===
                      (payerVehicle?.billingTiming ?? vehicle.billingTiming),
                  )?.label ?? "결제 차량에서 관리"}
                </dd>
              </div>
              {(payerVehicle ?? vehicle).paymentMethod === "transfer" && (
                <div>
                  <dt>입금자명</dt>
                  <dd>
                    {(payerVehicle ?? vehicle).payerNames.join(", ") ||
                      "미등록"}
                  </dd>
                </div>
              )}
              <div>
                <dt>부가세</dt>
                <dd>{vehicle.vatApplicable ? "10% 별도 적용" : "미적용"}</dd>
              </div>
              <div>
                <dt>묶음 차량</dt>
                <dd>
                  {linkedVehicles.length
                    ? linkedVehicles
                        .map((item) => `${formatVehiclePlate(item.plate)} · ${item.apartmentName}`)
                        .join(", ")
                    : "연결 없음"}
                </dd>
              </div>
              <div>
                <dt>세금계산서</dt>
                <dd>
                  {(payerVehicle ?? vehicle).taxInvoiceRequired
                    ? `${formatBusinessRegistrationNumber((payerVehicle ?? vehicle).businessRegistrationNumber)} · ${(payerVehicle ?? vehicle).taxInvoiceEmail}`
                    : "발행 불필요"}
                </dd>
              </div>
              {vehicle.note && (
                <div className="vehicle-summary-note">
                  <dt>요청 사항</dt>
                  <dd>{vehicle.note}</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="vehicle-summary-section">
            <h3>차량별 세차 비용 (차량별 기준)</h3>
            <p className="vehicle-summary-cost-note">
              정기 차량은 관리 주기, 랜덤 세차 차량은 1회 기준으로 계산했습니다.
            </p>
            {linkedVehicles.length > 0 &&
              bundleVehicles.some((item) => item.isRandomSchedule === true) && (
                <p className="vehicle-summary-cost-note">
                  랜덤 차량 비용은 차량별로 표시하며 묶음 합계에는 합산하지 않습니다. 청구는 선택한 대표 결제 차량의 결제 정보로 처리합니다.
                </p>
              )}
            <div className="vehicle-summary-cost-list">
              {linkedVehicles.map((item) => (
                <div className="vehicle-summary-cost-row" key={item.id}>
                  <strong>
                    <span className={vehiclePlateClassName(item.plate)}>
                      {formatVehiclePlate(item.plate)}
                    </span>{" "}
                    · {item.model} · {vehicleCostBasisLabel(item)}
                  </strong>
                  <span>
                    외부{" "}
                    {formatWon(
                      item.externalCost *
                        managementPeriodCostMultiplier(
                          item.managementPeriod,
                          item.isRandomSchedule === true,
                        ),
                    )}{" "}
                    · 내부{" "}
                    {formatWon(
                      item.interiorCost *
                        managementPeriodCostMultiplier(
                          item.managementPeriod,
                          item.isRandomSchedule === true,
                        ),
                    )}{" "}
                    · 할인{" "}
                    {formatWon(
                      item.discountCost *
                        managementPeriodCostMultiplier(
                          item.managementPeriod,
                          item.isRandomSchedule === true,
                        ),
                    )}{" "}
                    · 부가세{" "}
                    {item.vatApplicable ? formatWon(vehicleVatCost(item)) : "미적용"}
                  </span>
                  <b>{formatWon(vehicleTotalCost(item))}</b>
                </div>
              ))}
              <div className="vehicle-summary-cost-row vehicle-summary-cost-new">
                <strong>
                  <span className={vehiclePlateClassName(vehicle.plate)}>
                    {formatVehiclePlate(vehicle.plate)}
                  </span>{" "}
                  · {vehicle.model} · {vehicleCostBasisLabel(vehicle)} (신규)
                </strong>
                <span>
                  외부{" "}
                  {formatWon(
                    vehicle.externalCost *
                      managementPeriodCostMultiplier(
                        vehicle.managementPeriod,
                        vehicle.isRandomSchedule === true,
                      ),
                  )}{" "}
                  · 내부{" "}
                  {formatWon(
                    vehicle.interiorCost *
                      managementPeriodCostMultiplier(
                        vehicle.managementPeriod,
                        vehicle.isRandomSchedule === true,
                      ),
                  )}{" "}
                  · 할인{" "}
                  {formatWon(
                    vehicle.discountCost *
                      managementPeriodCostMultiplier(
                        vehicle.managementPeriod,
                        vehicle.isRandomSchedule === true,
                      ),
                  )}{" "}
                  · 부가세{" "}
                  {vehicle.vatApplicable
                    ? formatWon(vehicleVatCost(vehicle))
                    : "미적용"}
                </span>
                <b>{formatWon(vehicleTotalCost(vehicle))}</b>
              </div>
            </div>
            <div className="vehicle-summary-totals">
              <div>
                <span>외부 비용 합계</span>
                <strong>{formatWon(bundleCosts.external)}</strong>
              </div>
              <div>
                <span>내부 비용 합계</span>
                <strong>{formatWon(bundleCosts.interior)}</strong>
              </div>
              <div>
                <span>할인 비용 합계</span>
                <strong>{formatWon(bundleCosts.discount)}</strong>
              </div>
              <div>
                <span>부가세 합계</span>
                <strong>{formatWon(bundleCosts.vat)}</strong>
              </div>
              <div className="vehicle-summary-grand-total">
                <span>
                  {linkedVehicles.length > 0
                    ? `정기 차량 묶음 합계 (${bundleCostVehicles.length}대)`
                    : `차량 결제 금액 (${bundleCostVehicles.length}대)`}
                </span>
                <strong>{formatWon(bundleTotal)}</strong>
              </div>
            </div>
          </section>

          {error && (
            <div className="vehicle-summary-error" role="alert">
              {error}
            </div>
          )}
        </div>

        <footer className="vehicle-summary-footer">
          <button
            autoFocus
            className="vehicle-summary-cancel"
            disabled={isSaving}
            onClick={onCancel}
            type="button"
          >
            수정하기
          </button>
          <button
            className="submit-button"
            disabled={isSaving}
            onClick={onConfirm}
            type="button"
          >
            {isSaving ? "등록 중..." : "등록 확정"}
          </button>
        </footer>
      </section>
    </div>
  );
}

type ScheduleMemoTarget =
  | {
      vehicleId: string;
      date: string;
      scheduledDate: string;
      source: "daily" | "detail";
      kind: "postponement";
      status: VehiclePostponementStatus;
      isEditing: boolean;
    }
  | {
      vehicleId: string;
      date: string;
      source: "daily" | "detail";
      kind: "special-note";
      isEditing: boolean;
    };

function ScheduleManagement({
  employees,
  logs,
  vehiclePostponements,
  vehicleScheduleHorizons,
  vehicleWashAdditions,
  vehicleWashCancellations,
  vehicleWashMemos,
  vehicleWashRecords,
  vehicleWashReschedules,
  vehicleWashServiceOverrides,
  vehicles,
  onVehicleScheduleCancel,
  onVehicleWashReschedule,
  onVehicleScheduleAdd,
  onVehicleSchedulePeriodExtend,
  onVehicleWashStatusChange,
  onVehicleWashPostpone,
  onVehicleWashSpecialNoteChange,
  onVehicleEdit,
}: {
  employees: Employee[];
  logs: WashLog[];
  vehiclePostponements: VehiclePostponementRecord[];
  vehicleScheduleHorizons: VehicleScheduleHorizon[];
  vehicleWashAdditions: VehicleWashAddition[];
  vehicleWashCancellations: VehicleWashCancellation[];
  vehicleWashMemos: VehicleWashMemo[];
  vehicleWashRecords: VehicleWashRecord[];
  vehicleWashReschedules: VehicleWashReschedule[];
  vehicleWashServiceOverrides: VehicleWashServiceOverride[];
  vehicles: Vehicle[];
  onVehicleScheduleCancel: (
    vehicleId: string,
    scheduledDate: string,
  ) => Promise<VehicleWashCancellation>;
  onVehicleWashReschedule: (
    vehicleId: string,
    scheduledDate: string,
    rescheduledDate: string,
  ) => Promise<VehicleWashReschedule>;
  onVehicleScheduleAdd: (
    vehicleId: string,
    date: string,
  ) => Promise<VehicleWashAddition>;
  onVehicleSchedulePeriodExtend: (
    vehicleId: string,
  ) => Promise<VehicleScheduleHorizon>;
  onVehicleWashStatusChange: (
    vehicleId: string,
    date: string,
    status: VehicleWashStatus,
    memo?: string,
  ) => Promise<VehicleWashStatusResult>;
  onVehicleWashPostpone: (
    vehicleId: string,
    scheduledDate: string,
    rescheduledDate: string,
    status: VehiclePostponementStatus | null,
    memo: string,
  ) => Promise<void>;
  onVehicleWashSpecialNoteChange: (
    vehicleId: string,
    date: string,
    specialNote: string,
  ) => Promise<VehicleWashMemo>;
  onVehicleEdit: (vehicle: Vehicle) => void;
}) {
  const [selectedDate, setSelectedDate] = useState(() =>
    localDateString(new Date()),
  );
  const [visibleCalendarMonth, setVisibleCalendarMonth] = useState(() =>
    localDateString(new Date()).slice(0, 7),
  );
  const [isCalendarMonthPickerOpen, setIsCalendarMonthPickerOpen] =
    useState(false);
  const [scheduleDetailVehicleId, setScheduleDetailVehicleId] = useState<
    string | null
  >(null);
  const [scheduleDateRangeDraft, setScheduleDateRangeDraft] = useState(() =>
    defaultScheduleDateRange(localDateString(new Date())),
  );
  const [scheduleDateRange, setScheduleDateRange] = useState(() =>
    defaultScheduleDateRange(localDateString(new Date())),
  );
  const scheduleDetailFocusRef = useRef<HTMLButtonElement | null>(null);
  const [selectedApartmentArea, setSelectedApartmentArea] = useState<
    "guwol" | "songdo"
  >("guwol");
  const [pendingVehicleId, setPendingVehicleId] = useState<string | null>(null);
  const [pendingRescheduleKey, setPendingRescheduleKey] = useState<
    string | null
  >(null);
  const [pendingScheduleDeleteKey, setPendingScheduleDeleteKey] = useState<
    string | null
  >(null);
  const [pendingScheduleAddVehicleId, setPendingScheduleAddVehicleId] =
    useState<string | null>(null);
  const [isScheduleAddDialogOpen, setIsScheduleAddDialogOpen] =
    useState(false);
  const [scheduleAddDateDraft, setScheduleAddDateDraft] = useState("");
  const [scheduleAddError, setScheduleAddError] = useState("");
  const [pendingSchedulePeriodVehicleId, setPendingSchedulePeriodVehicleId] =
    useState<string | null>(null);
  const [scheduleDetailStatusDrafts, setScheduleDetailStatusDrafts] = useState<
    Record<string, { status: VehicleWashStatus }>
  >({});
  const [pendingScheduleDetailStatusKey, setPendingScheduleDetailStatusKey] =
    useState<string | null>(null);
  const [postponementMemoTarget, setPostponementMemoTarget] =
    useState<ScheduleMemoTarget | null>(null);
  const [postponementRescheduleDateDraft, setPostponementRescheduleDateDraft] =
    useState("");
  const [postponementMemoDraft, setPostponementMemoDraft] = useState("");
  const [postponementMemoError, setPostponementMemoError] = useState("");
  const [isSavingPostponementMemo, setIsSavingPostponementMemo] =
    useState(false);
  const [scheduleDetailNotice, setScheduleDetailNotice] = useState("");
  const [scheduleDetailNoticeType, setScheduleDetailNoticeType] = useState<
    "success" | "error"
  >("success");
  const [statusDrafts, setStatusDrafts] = useState<
    Record<string, { status: VehicleWashStatus }>
  >({});
  const [notice, setNotice] = useState("");
  const [noticeType, setNoticeType] = useState<"success" | "error">("success");
  const selectedApartments =
    selectedApartmentArea === "guwol"
      ? GUWOL_APARTMENT_NAMES
      : SONGDO_APARTMENT_NAMES;
  const scheduleHorizonByVehicleId = useMemo(
    () => {
      const storedHorizons = new Map(
        vehicleScheduleHorizons.map((horizon) => [
          horizon.vehicleId,
          horizon,
        ]),
      );
      return new Map(
        vehicles.map((vehicle) => [
          vehicle.id,
          effectiveVehicleScheduleHorizon(
            vehicle,
            storedHorizons.get(vehicle.id),
          ),
        ]),
      );
    },
    [vehicleScheduleHorizons, vehicles],
  );
  const getScheduleService = (vehicle: Vehicle) =>
    getVehicleWashServiceOnDate(
      vehicle,
      selectedDate,
      vehicleWashReschedules,
      scheduleHorizonByVehicleId.get(vehicle.id)?.throughDate,
      vehicleWashCancellations,
      vehicleWashAdditions,
      vehicleWashServiceOverrides,
    );

  const scheduledVehicles = useMemo(
    () =>
      vehicles
        .filter(
          (vehicle) =>
            selectedApartments.includes(vehicle.apartmentName) &&
            isVehicleScheduledOnDate(
              vehicle,
              selectedDate,
              vehicleWashReschedules,
              scheduleHorizonByVehicleId.get(vehicle.id)?.throughDate,
              vehicleWashCancellations,
              vehicleWashAdditions,
            ),
        )
        .sort(
          (a, b) =>
            a.apartmentName.localeCompare(b.apartmentName) ||
            Number(a.apartmentBuilding) - Number(b.apartmentBuilding),
        ),
    [
      scheduleHorizonByVehicleId,
      selectedApartments,
      selectedDate,
      vehicleWashAdditions,
      vehicleWashCancellations,
      vehicleWashReschedules,
      vehicles,
    ],
  );
  const completedIds = useMemo(
    () =>
      new Set(
        [
          ...vehicleWashRecords
            .filter((record) => record.date === selectedDate)
            .map((record) => record.vehicleId),
          ...vehiclePostponements
            .filter(
              (record) =>
                record.date === selectedDate &&
                record.status === "postponed_completed",
            )
            .map((record) => record.vehicleId),
        ],
      ),
    [selectedDate, vehiclePostponements, vehicleWashRecords],
  );
  const postponementsByVehicleId = useMemo(
    () =>
      new Map<string, VehiclePostponementRecord>(
        vehiclePostponements
          .filter((record) => record.date === selectedDate)
          .map((record) => [record.vehicleId, record]),
      ),
    [selectedDate, vehiclePostponements],
  );
  const washMemosByVehicleId = useMemo(
    () =>
      new Map<string, VehicleWashMemo>(
        vehicleWashMemos
          .filter((record) => record.date === selectedDate)
          .map((record) => [record.vehicleId, record]),
      ),
    [selectedDate, vehicleWashMemos],
  );
  const scheduledIds = useMemo(
    () => new Set(scheduledVehicles.map((vehicle) => vehicle.id)),
    [scheduledVehicles],
  );
  const completedOutsideSchedule = useMemo(
    () =>
      vehicles
        .filter(
          (vehicle) =>
            selectedApartments.includes(vehicle.apartmentName) &&
            completedIds.has(vehicle.id) && !scheduledIds.has(vehicle.id),
        )
        .sort(
          (a, b) =>
            a.apartmentName.localeCompare(b.apartmentName) ||
            Number(a.apartmentBuilding) - Number(b.apartmentBuilding),
        ),
    [completedIds, scheduledIds, selectedApartments, vehicles],
  );
  const postponedOutsideSchedule = useMemo(
    () =>
      vehicles
        .filter(
          (vehicle) =>
            selectedApartments.includes(vehicle.apartmentName) &&
            postponementsByVehicleId.has(vehicle.id) &&
            !scheduledIds.has(vehicle.id) &&
            !completedIds.has(vehicle.id),
        )
        .sort(
          (a, b) =>
            a.apartmentName.localeCompare(b.apartmentName) ||
            Number(a.apartmentBuilding) - Number(b.apartmentBuilding),
        ),
    [
      completedIds,
      postponementsByVehicleId,
      scheduledIds,
      selectedApartments,
      vehicles,
    ],
  );
  const vehiclesToDisplay = [
    ...scheduledVehicles,
    ...completedOutsideSchedule,
    ...postponedOutsideSchedule,
  ];
  const scheduleApartmentGroups =
    selectedApartmentArea === "guwol"
      ? [
          {
            label: "롯데",
            apartmentNames: ["구월동 롯데"],
            isSongdo: false,
          },
          {
            label: "힐스테이트",
            apartmentNames: ["구월동 힐스테이트"],
            isSongdo: false,
          },
        ]
      : [
          {
            label: "송도",
            apartmentNames: SONGDO_APARTMENT_NAMES,
            isSongdo: true,
          },
        ];
  const scheduleWashStats = useMemo(() => {
    const createCounts = () => ({
      exterior: 0,
      interior: 0,
      sizes: {
        regular: 0,
        mid_large: 0,
        extra_large: 0,
        extra_extra_large: 0,
        unselected: 0,
      },
    });
    const stats = {
      total: createCounts(),
      completed: createCounts(),
      remaining: createCounts(),
    };
    const addWashCounts = (
      counts: typeof stats.total,
      vehicle: Vehicle,
      service: Service | "simple",
    ) => {
      if (service !== "interior") counts.exterior += 1;
      if (service === "inside-out" || service === "interior") {
        counts.interior += 1;
      }
      counts.sizes[vehicle.vehicleSize ?? "unselected"] += 1;
    };

    for (const vehicle of scheduledVehicles) {
      const service = getScheduleService(vehicle);
      addWashCounts(stats.total, vehicle, service);
      if (completedIds.has(vehicle.id)) {
        addWashCounts(stats.completed, vehicle, service);
      } else if (
        postponementsByVehicleId.get(vehicle.id)?.status !== "postponed"
      ) {
        addWashCounts(stats.remaining, vehicle, service);
      }
    }

    for (const vehicle of completedOutsideSchedule) {
      const service = getScheduleService(vehicle);
      addWashCounts(stats.total, vehicle, service);
      addWashCounts(stats.completed, vehicle, service);
    }

    for (const vehicle of postponedOutsideSchedule) {
      const service = getScheduleService(vehicle);
      addWashCounts(stats.total, vehicle, service);
    }

    return stats;
  }, [
    completedOutsideSchedule,
    completedIds,
    postponementsByVehicleId,
    postponedOutsideSchedule,
    scheduleHorizonByVehicleId,
    scheduledVehicles,
    selectedDate,
    vehicleWashAdditions,
    vehicleWashCancellations,
    vehicleWashReschedules,
    vehicleWashServiceOverrides,
  ]);
  const renderVehicleSizeCounts = (counts: typeof scheduleWashStats.total) => (
    <div className="schedule-stat-sizes">
      {VEHICLE_SIZES.filter((size) => counts.sizes[size.value] > 0).map((size) => (
        <span key={size.value}>
          {size.label} {counts.sizes[size.value]}대
        </span>
      ))}
      {counts.sizes.unselected > 0 && (
        <span>미선택 {counts.sizes.unselected}대</span>
      )}
    </div>
  );
  const calendarMonthDate = new Date(`${visibleCalendarMonth}-01T00:00:00`);
  const calendarMonthYear = calendarMonthDate.getFullYear();
  const calendarMonthIndex = calendarMonthDate.getMonth();
  const calendarMonthDayCount = new Date(
    calendarMonthYear,
    calendarMonthIndex + 1,
    0,
  ).getDate();
  const calendarStartOffset = calendarMonthDate.getDay();
  const calendarCellCount =
    Math.ceil((calendarStartOffset + calendarMonthDayCount) / 7) * 7;
  const calendarMonthLabel = new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
  }).format(calendarMonthDate);
  const currentCalendarYear = new Date().getFullYear();
  const earliestVehicleYear = vehicles.reduce((earliestYear, vehicle) => {
    const startYear = Number(vehicle.startDate.slice(0, 4));
    return Number.isInteger(startYear)
      ? Math.min(earliestYear, startYear)
      : earliestYear;
  }, currentCalendarYear - 10);
  const calendarYearOptions = Array.from(
    {
      length:
        Math.max(currentCalendarYear + 10, calendarMonthYear) -
        Math.min(earliestVehicleYear, calendarMonthYear) +
        1,
    },
    (_, index) =>
      Math.min(earliestVehicleYear, calendarMonthYear) + index,
  );
  const scheduleDetailVehicle = vehicles.find(
    (vehicle) => vehicle.id === scheduleDetailVehicleId,
  );
  const scheduleDetailHorizon = scheduleDetailVehicle
    ? scheduleHorizonByVehicleId.get(scheduleDetailVehicle.id)
    : undefined;
  const scheduleDetailThroughDate =
    scheduleDetailHorizon?.throughDate ??
    scheduleDetailVehicle?.startDate ??
    "";
  const scheduleDetailStartDate = scheduleDateRange.startDate;
  const scheduleDetailEndDate = scheduleDateRange.endDate;
  const isScheduleDateRangeDraftValid =
    Boolean(scheduleDateRangeDraft.startDate) &&
    Boolean(scheduleDateRangeDraft.endDate) &&
    scheduleDateRangeDraft.startDate <= scheduleDateRangeDraft.endDate;
  const todayDate = localDateString(new Date());
  const scheduleDetailEntries =
    scheduleDetailVehicle &&
    scheduleDetailStartDate <= scheduleDetailEndDate
    ? (() => {
        const completedDates = new Set(
          [
            ...vehicleWashRecords
              .filter(
                (record) =>
                  record.vehicleId === scheduleDetailVehicle.id &&
                  record.date >= scheduleDetailStartDate &&
                  record.date <= scheduleDetailEndDate,
              )
              .map((record) => record.date),
            ...vehiclePostponements
              .filter(
                (record) =>
                  record.vehicleId === scheduleDetailVehicle.id &&
                  record.status === "postponed_completed" &&
                  record.date >= scheduleDetailStartDate &&
                  record.date <= scheduleDetailEndDate,
              )
              .map((record) => record.date),
          ],
        );
        const postponements = vehiclePostponements.filter(
          (record) =>
            record.vehicleId === scheduleDetailVehicle.id &&
            record.date >= scheduleDetailStartDate &&
            record.date <= scheduleDetailEndDate,
        );
        const memos = vehicleWashMemos.filter(
          (record) =>
            record.vehicleId === scheduleDetailVehicle.id &&
            record.date >= scheduleDetailStartDate &&
            record.date <= scheduleDetailEndDate,
        );
        const reschedules = vehicleWashReschedules.filter(
          (record) => record.vehicleId === scheduleDetailVehicle.id,
        );
        const cancellations = vehicleWashCancellations.filter(
          (record) => record.vehicleId === scheduleDetailVehicle.id,
        );
        const additions = vehicleWashAdditions.filter(
          (record) => record.vehicleId === scheduleDetailVehicle.id,
        );
        const postponementsByDate = new Map(
          postponements.map((record) => [record.date, record]),
        );
        const memosByDate = new Map(
          memos.map((record) => [record.date, record]),
        );
        const dates = new Set([
          ...completedDates,
          ...postponementsByDate.keys(),
          ...memosByDate.keys(),
        ]);
        const startTimestamp = new Date(
          `${scheduleDetailStartDate}T00:00:00.000Z`,
        ).getTime();
        const endTimestamp = new Date(
          `${scheduleDetailEndDate}T00:00:00.000Z`,
        ).getTime();
        for (
          let timestamp = startTimestamp;
          timestamp <= endTimestamp;
          timestamp += 24 * 60 * 60 * 1000
        ) {
          const date = new Date(timestamp).toISOString().slice(0, 10);
          if (
            isVehicleScheduledOnDate(
              scheduleDetailVehicle,
              date,
              reschedules,
              scheduleDetailThroughDate,
              cancellations,
              additions,
            )
          ) {
            dates.add(date);
          }
        }
        return [...dates]
          .sort()
          .map((date) => {
            const isScheduled = isVehicleScheduledOnDate(
              scheduleDetailVehicle,
              date,
              reschedules,
              scheduleDetailThroughDate,
              cancellations,
              additions,
            );
            const isCompleted = completedDates.has(date);
            const postponement = postponementsByDate.get(date);
            const reschedule = reschedules.find(
              (record) => record.rescheduledDate === date,
            );
            const status: VehicleWashStatus =
              postponement?.status === "postponed_completed"
                ? "postponed_completed"
                : isCompleted
                  ? "completed"
                  : postponement
                    ? "postponed"
                    : "scheduled";
            const service =
              isScheduled
                ? serviceLabel(
                    getVehicleWashServiceOnDate(
                      scheduleDetailVehicle,
                      date,
                      reschedules,
                      scheduleDetailThroughDate,
                      cancellations,
                      additions,
                      vehicleWashServiceOverrides,
                    ),
                  )
                : vehicleServiceLabel(scheduleDetailVehicle);
            const memo = memosByDate.get(date);
            return {
              canReschedule: isScheduled && !isCompleted,
              date,
              isCompleted,
              isFocused: date === selectedDate,
              isScheduled,
              isToday: date === todayDate,
              memo: vehicleWashMemoText(memo),
              postponement,
              scheduledDate: reschedule?.scheduledDate ?? date,
              service,
              status,
            };
          });
      })()
    : [];
  const scheduleDetailTimelineEntries = scheduleDetailEntries;

  useEffect(() => {
    if (scheduleDetailVehicleId) {
      scheduleDetailFocusRef.current?.scrollIntoView({ block: "center" });
    }
  }, [
    scheduleDateRange.endDate,
    scheduleDateRange.startDate,
    scheduleDetailVehicleId,
  ]);
  const dailyCountLogs = logs
    .filter(
      (log) =>
        log.date === selectedDate &&
        selectedApartments.includes(log.apartmentName),
    )
    .sort(
      (a, b) =>
        a.apartmentName.localeCompare(b.apartmentName) ||
        a.employeeId.localeCompare(b.employeeId),
    );
  const isFutureDate = selectedDate > localDateString(new Date());

  function sortVehiclesByBuilding(apartmentVehicles: Vehicle[]) {
    return [...apartmentVehicles].sort(
      (a, b) =>
        Number(a.apartmentBuilding) - Number(b.apartmentBuilding) ||
        a.plate.localeCompare(b.plate),
    );
  }

  function shiftCalendarMonth(months: number) {
    const date = new Date(
      calendarMonthYear,
      calendarMonthIndex + months,
      1,
    );
    setVisibleCalendarMonth(localDateString(date).slice(0, 7));
  }

  function changeCalendarYear(year: number) {
    setVisibleCalendarMonth(
      `${year}-${String(calendarMonthIndex + 1).padStart(2, "0")}`,
    );
  }

  function changeCalendarMonth(month: number) {
    setVisibleCalendarMonth(
      `${calendarMonthYear}-${String(month).padStart(2, "0")}`,
    );
    setIsCalendarMonthPickerOpen(false);
  }

  function selectCalendarDay(date: string) {
    setSelectedDate(date);
    if (date.slice(0, 7) !== visibleCalendarMonth) {
      setVisibleCalendarMonth(date.slice(0, 7));
    }
  }

  function applyScheduleDateRange(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!isScheduleDateRangeDraftValid) return;
    setScheduleDateRange(scheduleDateRangeDraft);
  }

  function openScheduleAddDialog() {
    if (
      !scheduleDetailVehicle ||
      !scheduleDetailVehicle.isActive
    ) {
      return;
    }
    setScheduleAddDateDraft("");
    setScheduleAddError("");
    setIsScheduleAddDialogOpen(true);
  }

  async function addWashSchedule(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!scheduleDetailVehicle || !scheduleDetailVehicle.isActive) return;
    setPendingScheduleAddVehicleId(scheduleDetailVehicle.id);
    setScheduleAddError("");
    setScheduleDetailNotice("");
    try {
      const saved = await onVehicleScheduleAdd(
        scheduleDetailVehicle.id,
        scheduleAddDateDraft,
      );
      const nextRange = {
        startDate:
          scheduleDateRange.startDate > saved.date
            ? saved.date
            : scheduleDateRange.startDate,
        endDate:
          scheduleDateRange.endDate < saved.date
            ? saved.date
            : scheduleDateRange.endDate,
      };
      setScheduleDateRange(nextRange);
      setScheduleDateRangeDraft(nextRange);
      setSelectedDate(saved.date);
      setVisibleCalendarMonth(saved.date.slice(0, 7));
      setIsScheduleAddDialogOpen(false);
      setScheduleDetailNotice(
        `${formatScheduleDate(saved.date)}에 세차 일정을 추가했습니다.`,
      );
      setScheduleDetailNoticeType("success");
    } catch (error) {
      setScheduleAddError(
        errorMessage(error, "세차 일정을 추가하지 못했습니다."),
      );
    } finally {
      setPendingScheduleAddVehicleId(null);
    }
  }

  async function extendSchedulePeriod() {
    if (
      !scheduleDetailVehicle ||
      !scheduleDetailHorizon ||
      !scheduleDetailVehicle.isActive
    ) {
      return;
    }
    setPendingSchedulePeriodVehicleId(scheduleDetailVehicle.id);
    setScheduleDetailNotice("");
    try {
      const saved = await onVehicleSchedulePeriodExtend(
        scheduleDetailVehicle.id,
      );
      const nextRange = {
        startDate:
          scheduleDateRange.startDate > saved.throughDate
            ? saved.throughDate
            : scheduleDateRange.startDate,
        endDate: saved.throughDate,
      };
      setScheduleDateRange(nextRange);
      setScheduleDateRangeDraft(nextRange);
      setScheduleDetailNotice(
        `다음 관리 주기 일정을 ${formatScheduleDate(saved.throughDate)}까지 추가했습니다.`,
      );
      setScheduleDetailNoticeType("success");
    } catch (error) {
      setScheduleDetailNotice(
        errorMessage(error, "다음 관리 주기 일정을 추가하지 못했습니다."),
      );
      setScheduleDetailNoticeType("error");
    } finally {
      setPendingSchedulePeriodVehicleId(null);
    }
  }

  async function saveScheduleReschedule(
    entry: (typeof scheduleDetailEntries)[number],
    rescheduledDate: string,
  ) {
    if (!scheduleDetailVehicle) return;
    const draftKey = `${scheduleDetailVehicle.id}:${entry.scheduledDate}`;
    if (rescheduledDate === entry.date) return;

    setPendingRescheduleKey(draftKey);
    setScheduleDetailNotice("");
    try {
      if (rescheduledDate > entry.date) {
        await onVehicleWashPostpone(
          scheduleDetailVehicle.id,
          entry.scheduledDate,
          rescheduledDate,
          null,
          entry.memo,
        );
      } else {
        await onVehicleWashReschedule(
          scheduleDetailVehicle.id,
          entry.scheduledDate,
          rescheduledDate,
        );
      }
      if (entry.isFocused) {
        setSelectedDate(rescheduledDate);
        setVisibleCalendarMonth(rescheduledDate.slice(0, 7));
        const includeRescheduledDate = (range: {
          startDate: string;
          endDate: string;
        }) => ({
          startDate:
            range.startDate > rescheduledDate
              ? rescheduledDate
              : range.startDate,
          endDate:
            range.endDate < rescheduledDate ? rescheduledDate : range.endDate,
        });
        setScheduleDateRange(includeRescheduledDate);
        setScheduleDateRangeDraft(includeRescheduledDate);
      }
      setScheduleDetailNotice(
        rescheduledDate === entry.scheduledDate
          ? "세차 일정을 원래 날짜로 되돌렸습니다."
          : rescheduledDate > entry.date
            ? "세차 일정을 연기했습니다."
            : "세차 일정을 변경했습니다.",
      );
      setScheduleDetailNoticeType("success");
    } catch (error) {
      setScheduleDetailNotice(
        errorMessage(error, "세차 일정을 변경하지 못했습니다."),
      );
      setScheduleDetailNoticeType("error");
    } finally {
      setPendingRescheduleKey(null);
    }
  }

  async function deleteScheduleEntry(
    entry: (typeof scheduleDetailEntries)[number],
  ) {
    if (!scheduleDetailVehicle) return;
    if (
      !window.confirm(
        `${formatScheduleDate(entry.date)} 세차 일정을 삭제할까요? 삭제된 정기 일정은 다시 표시되지 않습니다.`,
      )
    ) {
      return;
    }
    const deleteKey = `${scheduleDetailVehicle.id}:${entry.scheduledDate}`;
    setPendingScheduleDeleteKey(deleteKey);
    setScheduleDetailNotice("");
    try {
      await onVehicleScheduleCancel(
        scheduleDetailVehicle.id,
        entry.scheduledDate,
      );
      setScheduleDetailNotice("세차 일정을 삭제했습니다.");
      setScheduleDetailNoticeType("success");
    } catch (error) {
      setScheduleDetailNotice(
        errorMessage(error, "세차 일정을 삭제하지 못했습니다."),
      );
      setScheduleDetailNoticeType("error");
    } finally {
      setPendingScheduleDeleteKey(null);
    }
  }

  async function saveScheduleDetailStatus(
    entry: (typeof scheduleDetailEntries)[number],
    status: VehicleWashStatus,
    memo?: string,
  ) {
    if (!scheduleDetailVehicle) return;
    const statusKey = `${scheduleDetailVehicle.id}:${entry.date}`;
    setPendingScheduleDetailStatusKey(statusKey);
    setScheduleDetailNotice("");
    try {
      await onVehicleWashStatusChange(
        scheduleDetailVehicle.id,
        entry.date,
        status,
        memo,
      );
      setScheduleDetailStatusDrafts((current) => {
        const next = { ...current };
        delete next[statusKey];
        return next;
      });
      setScheduleDetailNotice(
        `${vehicleWashStatusLabel(status)} 상태로 변경했습니다.`,
      );
      setScheduleDetailNoticeType("success");
    } catch (error) {
      setScheduleDetailStatusDrafts((current) => {
        const next = { ...current };
        delete next[statusKey];
        return next;
      });
      setScheduleDetailNotice(
        errorMessage(error, "세차 상태를 저장하지 못했습니다."),
      );
      setScheduleDetailNoticeType("error");
    } finally {
      setPendingScheduleDetailStatusKey(null);
    }
  }

  function selectScheduleDetailStatus(
    entry: (typeof scheduleDetailEntries)[number],
    status: VehicleWashStatus,
  ) {
    if (!scheduleDetailVehicle) return;
    if (status === "postponed") {
      openPostponementMemo(
        scheduleDetailVehicle.id,
        entry.scheduledDate,
        entry.date,
        "detail",
        currentScheduleDetailStatus(entry),
        entry.memo,
      );
      return;
    }
    const statusKey = `${scheduleDetailVehicle.id}:${entry.date}`;
    setScheduleDetailStatusDrafts((current) => ({
      ...current,
      [statusKey]: { status },
    }));
    void saveScheduleDetailStatus(entry, status);
  }

  function renderScheduleDetailEntry(
    entry: (typeof scheduleDetailEntries)[number],
  ) {
    if (!scheduleDetailVehicle) return null;
    const statusKey = `${scheduleDetailVehicle.id}:${entry.date}`;
    const statusDraft = scheduleDetailStatusDrafts[statusKey];
    const currentStatus: VehicleWashStatus =
      statusDraft?.status ??
      entry.status;
    const draftKey = `${scheduleDetailVehicle.id}:${entry.scheduledDate}`;
    const isSaving = pendingRescheduleKey === draftKey;
    const isDeleting = pendingScheduleDeleteKey === draftKey;
    return (
      <div
        className={`schedule-detail-entry${entry.isToday ? " schedule-detail-entry-today" : ""}`}
        key={entry.date}
      >
        {entry.canReschedule ? (
          <div className="schedule-detail-entry-select schedule-detail-entry-date-edit">
            <label>
              <span className="visually-hidden">세차 날짜 변경</span>
              <input
                aria-label={`${formatScheduleDate(entry.date)} 세차 날짜 변경`}
                className={`schedule-detail-entry-date${entry.isFocused ? " schedule-detail-entry-date-selected" : ""}`}
                disabled={pendingRescheduleKey !== null}
                onChange={(event) => {
                  const selectedDate = event.currentTarget.value;
                  if (!selectedDate || selectedDate === entry.date) return;
                  void saveScheduleReschedule(entry, selectedDate);
                }}
                type="date"
                value={entry.date}
              />
            </label>
            <span className="schedule-detail-entry-service">{entry.service}</span>
          </div>
        ) : (
          <button
            aria-label={`${formatScheduleDate(entry.date)} ${entry.service}, 날짜 선택`}
            aria-current={entry.isFocused ? "date" : undefined}
            className="schedule-detail-entry-select"
            onClick={() => {
              setSelectedDate(entry.date);
              setVisibleCalendarMonth(entry.date.slice(0, 7));
              setScheduleDetailVehicleId(null);
            }}
            ref={entry.isFocused ? scheduleDetailFocusRef : undefined}
            type="button"
          >
            <span
              className={`schedule-detail-entry-date${entry.isFocused ? " schedule-detail-entry-date-selected" : ""}`}
            >
              {formatScheduleDate(entry.date)}
            </span>
            <span className="schedule-detail-entry-service">{entry.service}</span>
          </button>
        )}
        <div className="schedule-detail-entry-controls">
          <div className="schedule-detail-entry-status-control">
            <select
              aria-label={`${formatScheduleDate(entry.date)} 세차 상태`}
              className={`schedule-detail-entry-status-select schedule-detail-status-select-${currentStatus}`}
              disabled={pendingScheduleDetailStatusKey !== null}
              onChange={(event) => {
                if (isVehicleWashStatus(event.target.value)) {
                  selectScheduleDetailStatus(entry, event.target.value);
                }
              }}
              value={
                currentStatus === "postponed_completed"
                  ? "completed"
                  : currentStatus
              }
            >
              <option value="scheduled">세차 예정</option>
              <option
                disabled={
                  entry.date > todayDate &&
                  currentStatus !== "completed" &&
                  currentStatus !== "postponed_completed"
                }
                value="completed"
              >
                세차 완료
              </option>
              <option value="postponed">일정 연기</option>
            </select>
          </div>
          {entry.canReschedule && (
            <button
              aria-label={`${formatScheduleDate(entry.date)} 세차 일정 삭제`}
              className="schedule-detail-entry-delete"
              disabled={isDeleting || isSaving}
              onClick={() => void deleteScheduleEntry(entry)}
              type="button"
            >
              {isDeleting ? "삭제 중..." : "삭제"}
            </button>
          )}
        </div>
        <WashMemoDisplay
          dateLabel={formatScheduleDate(entry.date)}
          label="특이 사항"
          memo={entry.memo}
          onEdit={() =>
            openSpecialNote(
              scheduleDetailVehicle.id,
              entry.date,
              "detail",
              entry.memo,
            )
          }
        />
      </div>
    );
  }

  async function saveVehicleWashStatus(
    vehicleId: string,
    date: string,
    status: VehicleWashStatus,
    memo?: string,
  ) {
    const statusKey = `${date}:${vehicleId}`;
    setPendingVehicleId(vehicleId);
    setNotice("");
    try {
      await onVehicleWashStatusChange(vehicleId, date, status, memo);
      setStatusDrafts((current) => {
        const next = { ...current };
        delete next[statusKey];
        return next;
      });
      setNotice(
        `${vehicleWashStatusLabel(status)} 상태로 변경했습니다.`,
      );
      setNoticeType("success");
    } catch (error) {
      setStatusDrafts((current) => {
        const next = { ...current };
        delete next[statusKey];
        return next;
      });
      setNotice(errorMessage(error, "세차 상태를 저장하지 못했습니다."));
      setNoticeType("error");
    } finally {
      setPendingVehicleId(null);
    }
  }

  function currentScheduleDetailStatus(
    entry: (typeof scheduleDetailEntries)[number],
  ): VehicleWashStatus {
    const statusKey = `${scheduleDetailVehicle?.id}:${entry.date}`;
    return scheduleDetailStatusDrafts[statusKey]?.status ?? entry.status;
  }

  function openPostponementMemo(
    vehicleId: string,
    scheduledDate: string,
    date: string,
    source: "daily" | "detail",
    currentStatus: VehicleWashStatus,
    existingMemo: string,
  ) {
    const isEditing =
      currentStatus === "postponed" ||
      currentStatus === "postponed_completed";
    const status: VehiclePostponementStatus =
      currentStatus === "postponed_completed"
        ? "postponed_completed"
        : "postponed";
    setPostponementMemoTarget({
      vehicleId,
      date,
      scheduledDate,
      source,
      kind: "postponement",
      status,
      isEditing,
    });
    setPostponementRescheduleDateDraft(date);
    setPostponementMemoDraft(existingMemo);
    setPostponementMemoError("");
  }

  function openSpecialNote(
    vehicleId: string,
    date: string,
    source: "daily" | "detail",
    existingNote: string,
  ) {
    setPostponementMemoTarget({
      vehicleId,
      date,
      source,
      kind: "special-note",
      isEditing: Boolean(existingNote.trim()),
    });
    setPostponementMemoDraft(existingNote);
    setPostponementMemoError("");
  }

  async function savePostponementMemo() {
    if (!postponementMemoTarget) return;
    const { date, source, isEditing, vehicleId } = postponementMemoTarget;
    const statusKey =
      source === "detail" ? `${vehicleId}:${date}` : `${date}:${vehicleId}`;
    setIsSavingPostponementMemo(true);
    setPostponementMemoError("");
    try {
      let successMessage: string;
      if (postponementMemoTarget.kind === "special-note") {
        await onVehicleWashSpecialNoteChange(
          vehicleId,
          date,
          postponementMemoDraft,
        );
        successMessage = isEditing
          ? "특이 사항을 수정했습니다."
          : "특이 사항을 저장했습니다.";
      } else {
        await onVehicleWashPostpone(
          vehicleId,
          postponementMemoTarget.scheduledDate,
          postponementRescheduleDateDraft,
          postponementMemoTarget.status,
          postponementMemoDraft,
        );
        successMessage = isEditing
          ? `${formatScheduleDate(postponementRescheduleDateDraft)}로 연기 일정을 수정했습니다.`
          : `${formatScheduleDate(postponementRescheduleDateDraft)}로 세차 일정을 연기했습니다.`;
        if (postponementRescheduleDateDraft !== date) {
          const updatedRange = {
            startDate:
              scheduleDateRange.startDate > postponementRescheduleDateDraft
                ? postponementRescheduleDateDraft
                : scheduleDateRange.startDate,
            endDate:
              scheduleDateRange.endDate < postponementRescheduleDateDraft
                ? postponementRescheduleDateDraft
                : scheduleDateRange.endDate,
          };
          setSelectedDate(postponementRescheduleDateDraft);
          setVisibleCalendarMonth(postponementRescheduleDateDraft.slice(0, 7));
          setScheduleDateRange(updatedRange);
          setScheduleDateRangeDraft(updatedRange);
        }
      }
      if (source === "detail") {
        if (postponementMemoTarget.kind === "postponement") {
          setScheduleDetailStatusDrafts((current) => {
            const next = { ...current };
            delete next[statusKey];
            return next;
          });
        }
        setScheduleDetailNotice(successMessage);
        setScheduleDetailNoticeType("success");
      } else {
        if (postponementMemoTarget.kind === "postponement") {
          setStatusDrafts((current) => {
            const next = { ...current };
            delete next[statusKey];
            return next;
          });
        }
        setNotice(successMessage);
        setNoticeType("success");
      }
      setPostponementMemoTarget(null);
    } catch (error) {
      setPostponementMemoError(
        errorMessage(error, "특이 사항을 저장하지 못했습니다."),
      );
    } finally {
      setIsSavingPostponementMemo(false);
    }
  }

  function selectVehicleWashStatus(
    vehicleId: string,
    status: VehicleWashStatus,
    currentStatus: VehicleWashStatus,
  ) {
    if (status === "postponed") {
      const scheduledDate =
        vehicleWashReschedules.find(
          (reschedule) =>
            reschedule.vehicleId === vehicleId &&
            reschedule.rescheduledDate === selectedDate,
        )?.scheduledDate ?? selectedDate;
      openPostponementMemo(
        vehicleId,
        scheduledDate,
        selectedDate,
        "daily",
        currentStatus,
        vehicleWashMemoText(washMemosByVehicleId.get(vehicleId)),
      );
      return;
    }
    const statusKey = `${selectedDate}:${vehicleId}`;
    setStatusDrafts((current) => ({
      ...current,
      [statusKey]: { status },
    }));
    void saveVehicleWashStatus(vehicleId, selectedDate, status);
  }

  function closePostponementMemo() {
    if (!isSavingPostponementMemo) {
      setPostponementMemoTarget(null);
      setPostponementMemoError("");
    }
  }

  function renderScheduleVehicle(vehicle: Vehicle) {
    const isCompleted = completedIds.has(vehicle.id);
    const isScheduled = scheduledIds.has(vehicle.id);
    const scheduleService = getScheduleService(vehicle);
    const isPending = pendingVehicleId === vehicle.id;
    const postponement = postponementsByVehicleId.get(vehicle.id);
    const statusKey = `${selectedDate}:${vehicle.id}`;
    const statusDraft = statusDrafts[statusKey];
    const savedMemos = washMemosByVehicleId.get(vehicle.id);
    const savedMemo = vehicleWashMemoText(savedMemos);
    const formattedPlate = formatVehiclePlate(vehicle.plate);
    const plateSuffix = formattedPlate.match(/^(.*?)(\d{4})$/);
    const currentStatus: VehicleWashStatus =
      statusDraft?.status ??
      (postponement?.status === "postponed_completed"
        ? "postponed_completed"
        : isCompleted
          ? "completed"
          : postponement?.status ?? "scheduled");
    return (
      <article className="vehicle-row schedule-vehicle-row" key={vehicle.id}>
        <button
          aria-label={`${formattedPlate} 차량 정보 수정`}
          className="schedule-vehicle-open"
          onClick={() => onVehicleEdit(vehicle)}
          type="button"
        >
          <span className="vehicle-row-icon">
            <Icon name="car" size={17} />
          </span>
          <span className="vehicle-main">
            <span className="schedule-vehicle-primary-line">
              <strong>
                {plateSuffix ? (
                  <>
                    {plateSuffix[1]}
                    <span className="schedule-vehicle-plate-suffix">
                      {plateSuffix[2]}
                    </span>
                  </>
                ) : (
                  formattedPlate
                )}
                {" · "}
                {vehicle.model}
                {vehicle.color ? ` · ${vehicle.color}` : ""}
              </strong>
              {scheduleService && (
                <span
                  className={`schedule-vehicle-service-type schedule-vehicle-service-${scheduleService}`}
                >
                  {serviceLabel(scheduleService)}
                </span>
              )}
            </span>
            <span>
              <strong className="schedule-vehicle-building">
                {vehicle.apartmentBuilding}동
              </strong>
              {vehicle.parkingFloor ? ` · ${vehicle.parkingFloor}` : ""}
              {" · "}
              {vehicleSizeLabel(vehicle.vehicleSize)}
            </span>
          </span>
        </button>
        <select
          aria-label={`${formattedPlate} 세차 상태`}
          className={`schedule-vehicle-status-select schedule-vehicle-status-${currentStatus}`}
          disabled={isPending || !selectedDate}
          onChange={(event) => {
            if (isVehicleWashStatus(event.target.value)) {
              selectVehicleWashStatus(
                vehicle.id,
                event.target.value,
                currentStatus,
              );
            }
          }}
          value={
            currentStatus === "postponed_completed"
              ? "completed"
              : currentStatus
          }
        >
          <option value="scheduled">세차 예정</option>
          <option
            disabled={
              isFutureDate &&
              currentStatus !== "completed" &&
              currentStatus !== "postponed_completed"
            }
            value="completed"
          >
            세차 완료
          </option>
          <option value="postponed">일정 연기</option>
        </select>
        <WashMemoDisplay
          dateLabel={formatScheduleDate(selectedDate)}
          label="특이 사항"
          memo={savedMemo}
          onEdit={() =>
            openSpecialNote(
              vehicle.id,
              selectedDate,
              "daily",
              savedMemo,
            )
          }
        />
      </article>
    );
  }

  return (
    <>
      <div className="page-heading schedule-page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> 세차 관리</div>
          <h1>세차 일정</h1>
          <p>날짜별 세차 예정 차량과 완료 상태를 확인하세요.</p>
        </div>
      </div>

      <div className="schedule-controls">
        <section aria-label="세차 일정 날짜 선택" className="schedule-calendar">
          <div className="schedule-calendar-heading">
            <div className="schedule-calendar-month-picker">
              <button
                aria-expanded={isCalendarMonthPickerOpen}
                aria-label={`연도와 월 선택: ${calendarMonthLabel}`}
                className="schedule-calendar-month-label"
                onClick={() =>
                  setIsCalendarMonthPickerOpen((isOpen) => !isOpen)
                }
                type="button"
              >
                <strong>{calendarMonthLabel}</strong>
                <Icon name="chevron" size={13} />
              </button>
              {isCalendarMonthPickerOpen && (
                <div
                  aria-label="연도와 월 선택"
                  className="schedule-calendar-month-picker-menu"
                  role="group"
                >
                  <label>
                    <span>연도</span>
                    <select
                      aria-label="달력 연도"
                      onChange={(event) =>
                        changeCalendarYear(Number(event.target.value))
                      }
                      value={calendarMonthYear}
                    >
                      {calendarYearOptions.map((year) => (
                        <option key={year} value={year}>
                          {year}년
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>월</span>
                    <select
                      aria-label="달력 월"
                      onChange={(event) =>
                        changeCalendarMonth(Number(event.target.value))
                      }
                      value={calendarMonthIndex + 1}
                    >
                      {Array.from({ length: 12 }, (_, index) => (
                        <option key={index + 1} value={index + 1}>
                          {index + 1}월
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="schedule-calendar-picker-close"
                    onClick={() => setIsCalendarMonthPickerOpen(false)}
                    type="button"
                  >
                    닫기
                  </button>
                </div>
              )}
            </div>
            <div className="schedule-calendar-month-navigation">
              <button
                aria-label="이전 달"
                className="schedule-calendar-month-button schedule-calendar-previous"
                onClick={() => shiftCalendarMonth(-1)}
                type="button"
              >
                <Icon name="chevron" size={16} />
              </button>
              <button
                aria-label="다음 달"
                className="schedule-calendar-month-button"
                onClick={() => shiftCalendarMonth(1)}
                type="button"
              >
                <Icon name="chevron" size={16} />
              </button>
            </div>
          </div>
          <div className="schedule-calendar-weekdays" aria-hidden="true">
            {CALENDAR_WEEKDAYS.map((weekday) => (
              <span key={weekday.short}>{weekday.short}</span>
            ))}
          </div>
          <div className="schedule-calendar-days">
            {Array.from({ length: calendarCellCount }, (_, index) => {
              const day = index - calendarStartOffset + 1;
              const date = new Date(
                calendarMonthYear,
                calendarMonthIndex,
                day,
              );
              const dateKey = localDateString(date);
              const isCurrentMonth =
                dateKey.slice(0, 7) === visibleCalendarMonth;
              const isSelected = dateKey === selectedDate;
              const isToday = dateKey === localDateString(new Date());
              return (
                <button
                  aria-label={`${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`}
                  aria-pressed={isSelected}
                  className={`schedule-calendar-day${isSelected ? " schedule-calendar-day-selected" : ""}${isToday ? " schedule-calendar-day-today" : ""}${!isCurrentMonth ? " schedule-calendar-day-outside-month" : ""}`}
                  key={dateKey}
                  onClick={() => selectCalendarDay(dateKey)}
                  type="button"
                >
                  {date.getDate()}
                </button>
              );
            })}
          </div>
          <div className="schedule-calendar-selected-date">
            <span>{formatDate(selectedDate)}</span>
          </div>
        </section>

        <fieldset className="schedule-apartment-filter">
          <legend className="field-label">아파트 선택</legend>
          <div
            aria-label="아파트 권역"
            className="schedule-apartment-area-options"
            role="radiogroup"
          >
            <label
              className={`schedule-apartment-area-option ${selectedApartmentArea === "guwol" ? "schedule-apartment-area-option-selected" : ""}`}
            >
              <input
                checked={selectedApartmentArea === "guwol"}
                name="schedule-apartment-area"
                onChange={() => setSelectedApartmentArea("guwol")}
                type="radio"
                value="guwol"
              />
              <span>구월동</span>
              <small>롯데 · 힐스테이트</small>
            </label>
            <label
              className={`schedule-apartment-area-option ${selectedApartmentArea === "songdo" ? "schedule-apartment-area-option-selected" : ""}`}
            >
              <input
                checked={selectedApartmentArea === "songdo"}
                name="schedule-apartment-area"
                onChange={() => setSelectedApartmentArea("songdo")}
                type="radio"
                value="songdo"
              />
              <span>송도</span>
              <small>1차 · 2차 · 3차</small>
            </label>
          </div>
        </fieldset>
      </div>

      {notice && (
        <div className={`notice notice-${noticeType}`} role="status">
          <span className="notice-icon">
            <Icon name={noticeType === "success" ? "check" : "bell"} size={16} />
          </span>
          {notice}
          <button type="button" aria-label="알림 닫기" onClick={() => setNotice("")}>×</button>
        </div>
      )}

      <div className="schedule-stats">
        <article className="schedule-stat-card">
          <span className="schedule-stat-label">예정 차량</span>
          <div className="schedule-stat-breakdown">
            <span><span>외부</span><strong>{scheduleWashStats.total.exterior}<small>대</small></strong></span>
            <span><span>내부</span><strong>{scheduleWashStats.total.interior}<small>대</small></strong></span>
          </div>
          {renderVehicleSizeCounts(scheduleWashStats.total)}
          <span className="schedule-stat-note">{formatDate(selectedDate)}</span>
        </article>
        <article className="schedule-stat-card schedule-stat-highlight">
          <span className="schedule-stat-label">완료</span>
          <div className="schedule-stat-breakdown">
            <span><span>외부</span><strong>{scheduleWashStats.completed.exterior}<small>대</small></strong></span>
            <span><span>내부</span><strong>{scheduleWashStats.completed.interior}<small>대</small></strong></span>
          </div>
          {renderVehicleSizeCounts(scheduleWashStats.completed)}
          <span className="schedule-stat-note">일정 외 완료 포함</span>
        </article>
        <article className="schedule-stat-card">
          <span className="schedule-stat-label">남은 차량</span>
          <div className="schedule-stat-breakdown">
            <span><span>외부</span><strong>{scheduleWashStats.remaining.exterior}<small>대</small></strong></span>
            <span><span>내부</span><strong>{scheduleWashStats.remaining.interior}<small>대</small></strong></span>
          </div>
          {renderVehicleSizeCounts(scheduleWashStats.remaining)}
          <span className="schedule-stat-note">완료 처리 대기</span>
        </article>
      </div>

      <section className="recent-section schedule-vehicles-section">
        <div className="recent-heading">
          <div>
            <h2>{selectedDate ? formatDate(selectedDate) : "날짜 선택"} 세차 차량</h2>
            <p>차량별 세차 상태를 선택하세요.</p>
          </div>
        </div>
        {vehiclesToDisplay.length ? (
          <div
            className={`schedule-apartment-results ${selectedApartmentArea === "guwol" ? "schedule-apartment-results-guwol" : "schedule-apartment-results-songdo"}`}
          >
            {scheduleApartmentGroups.map((group) => {
              const groupVehicles = vehiclesToDisplay.filter((vehicle) =>
                group.apartmentNames.includes(vehicle.apartmentName),
              );
              const groupServiceCounts = groupVehicles.reduce(
                (counts, vehicle) => {
                  const service = getScheduleService(vehicle);
                  if (service !== "interior") counts.exterior += 1;
                  if (service === "inside-out" || service === "interior") {
                    counts.interior += 1;
                  }
                  return counts;
                },
                { exterior: 0, interior: 0 },
              );
              return (
                <section
                  className="schedule-apartment-result-group"
                  key={group.label}
                >
                  <div className="schedule-apartment-result-heading">
                    <h3>{group.label}</h3>
                    <span>
                      외부 {groupServiceCounts.exterior}대 · 내부{" "}
                      {groupServiceCounts.interior}대
                    </span>
                  </div>
                  {group.isSongdo ? (
                    group.apartmentNames.map((apartmentName) => {
                      const stageVehicles = sortVehiclesByBuilding(
                        groupVehicles.filter(
                          (vehicle) =>
                            vehicle.apartmentName === apartmentName,
                        ),
                      );
                      return (
                        <section
                          className="schedule-songdo-stage"
                          key={apartmentName}
                        >
                          <h4>
                            {apartmentName.replace("송도 그린워크 ", "")}
                          </h4>
                          <div className="vehicle-list schedule-vehicle-list">
                            {stageVehicles.length ? (
                              stageVehicles.map(renderScheduleVehicle)
                            ) : (
                              <p className="schedule-stage-empty">
                                이 날짜의 차량이 없습니다.
                              </p>
                            )}
                          </div>
                        </section>
                      );
                    })
                  ) : (
                    <div className="vehicle-list schedule-vehicle-list">
                      {groupVehicles.length ? (
                        sortVehiclesByBuilding(groupVehicles).map(
                          renderScheduleVehicle,
                        )
                      ) : (
                        <p className="schedule-stage-empty">
                          이 날짜의 차량이 없습니다.
                        </p>
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <div className="empty-state schedule-empty-state">
            <span className="empty-icon"><Icon name="calendar" size={21} /></span>
            <div>
              <strong>이 날짜에 예정되거나 완료된 차량이 없어요</strong>
              <p>등록된 차량의 세차 주기와 시작일을 확인해 주세요.</p>
            </div>
          </div>
        )}
        {isFutureDate && (
          <p className="schedule-hint">
            미래 일정은 세차 완료 상태로 변경할 수 없습니다.
          </p>
        )}
        <p className="schedule-hint">
          차량별 세차 상태와 직원 급여용 세차 대수 기록은 별도로 관리됩니다.
        </p>
      </section>

      <section className="recent-section schedule-count-section">
        <div className="recent-heading">
          <div>
            <h2>직원별 세차 대수 기록</h2>
            <p>급여 계산에 사용하는 기존 아파트별 기록입니다.</p>
          </div>
          <span className="recent-count">{dailyCountLogs.length}건</span>
        </div>
        {dailyCountLogs.length ? (
          <div className="schedule-count-list">
            {dailyCountLogs.map((log) => (
              <div className="schedule-count-row" key={log.id}>
                <strong>
                  {employees.find((employee) => employee.id === log.employeeId)
                    ?.name ?? "직원"}
                </strong>
                <span>{log.apartmentName}</span>
                <span className="schedule-count-value">{log.count}대</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="schedule-count-empty">
            선택한 날짜에 저장된 직원별 세차 대수 기록이 없습니다.
          </div>
        )}
      </section>

      {scheduleDetailVehicle && (
        <div
          className="vehicle-summary-backdrop schedule-detail-backdrop"
          onClick={() => setScheduleDetailVehicleId(null)}
        >
          <section
            aria-labelledby="schedule-detail-title"
            aria-modal="true"
            className="vehicle-summary-dialog schedule-detail-dialog"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <header className="vehicle-summary-header">
              <div>
                <span className="eyebrow">
                  <span className="eyebrow-dot" /> 차량 일정
                </span>
                <h2 id="schedule-detail-title">
                  {formatVehiclePlate(scheduleDetailVehicle.plate)} 세차 일정
                </h2>
                <p>
                  {scheduleDetailVehicle.model}
                  {scheduleDetailVehicle.color
                    ? ` · ${scheduleDetailVehicle.color}`
                    : ""}
                  {" · "}
                  {scheduleDetailVehicle.apartmentName}{" "}
                  {scheduleDetailVehicle.apartmentBuilding}동
                </p>
              </div>
              <button
                aria-label="차량 일정 닫기"
                className="vehicle-summary-close"
                onClick={() => setScheduleDetailVehicleId(null)}
                type="button"
              >
                ×
              </button>
            </header>
            <div
              className={`vehicle-summary-content schedule-detail-content${scheduleDetailNotice ? " schedule-detail-content-notice" : ""}`}
            >
              <section className="schedule-detail-overview">
                <h3>
                  {scheduleDetailVehicle.isRandomSchedule === true
                    ? "랜덤 세차 정보"
                    : "정기 세차 정보"}
                </h3>
                <dl>
                  <div>
                    <dt>세차 주기</dt>
                    <dd>
                      {washFrequencyLabel(
                        scheduleDetailVehicle.washFrequency,
                        scheduleDetailVehicle.isRandomSchedule === true,
                      )}
                      {scheduleDetailVehicle.isRandomSchedule === true
                        ? ""
                        : scheduleDetailVehicle.washFrequency === "monthly"
                      ? ` · 매월 ${scheduleDetailVehicle.monthlyDay ?? Number(scheduleDetailVehicle.startDate.slice(8, 10))}일`
                        : scheduleDetailVehicle.weekdays.length
                          ? ` · ${sortWeekdaysSundayFirst(scheduleDetailVehicle.weekdays).join(", ")}요일`
                          : ""}
                    </dd>
                  </div>
                  <div>
                    <dt>첫 세차 예정일</dt>
                    <dd>{formatScheduleDate(scheduleDetailVehicle.startDate)}</dd>
                  </div>
                  <div>
                    <dt>관리 주기</dt>
                    <dd>
                      {managementPeriodLabel(
                        scheduleDetailVehicle.managementPeriod,
                        scheduleDetailVehicle.isRandomSchedule === true,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>진행 상태</dt>
                    <dd>
                      {scheduleDetailVehicle.isActive ? "세차 진행" : "세차 중단"}
                    </dd>
                  </div>
                </dl>
              </section>

              {scheduleDetailNotice && (
                <div
                  className={`notice notice-${scheduleDetailNoticeType}`}
                  role={
                    scheduleDetailNoticeType === "error" ? "alert" : "status"
                  }
                >
                  <span className="notice-icon">
                    <Icon
                      name={
                        scheduleDetailNoticeType === "success"
                          ? "check"
                          : "bell"
                      }
                      size={16}
                    />
                  </span>
                  {scheduleDetailNotice}
                  <button
                    aria-label="알림 닫기"
                    onClick={() => setScheduleDetailNotice("")}
                    type="button"
                  >
                    ×
                  </button>
                </div>
              )}

              <section className="schedule-detail-timeline">
                <div className="schedule-detail-timeline-heading">
                  <div>
                    <h3>전체 세차 일정</h3>
                    <p>
                      선택한 기간의 세차 일정 · 미완료 일정은 날짜 변경 가능
                    </p>
                  </div>
                  <span>{scheduleDetailTimelineEntries.length}건</span>
                </div>
                <form
                  className="schedule-detail-date-search"
                  onSubmit={applyScheduleDateRange}
                >
                  <label>
                    <span>시작일</span>
                    <input
                      aria-label="세차 일정 시작일"
                      onChange={(event) =>
                        setScheduleDateRangeDraft((current) => ({
                          ...current,
                          startDate: event.target.value,
                        }))
                      }
                      required
                      type="date"
                      value={scheduleDateRangeDraft.startDate}
                    />
                  </label>
                  <label>
                    <span>종료일</span>
                    <input
                      aria-label="세차 일정 종료일"
                      onChange={(event) =>
                        setScheduleDateRangeDraft((current) => ({
                          ...current,
                          endDate: event.target.value,
                        }))
                      }
                      required
                      type="date"
                      value={scheduleDateRangeDraft.endDate}
                    />
                  </label>
                  <button
                    disabled={
                      !isScheduleDateRangeDraftValid ||
                      (scheduleDateRangeDraft.startDate ===
                        scheduleDateRange.startDate &&
                        scheduleDateRangeDraft.endDate ===
                          scheduleDateRange.endDate)
                    }
                    type="submit"
                  >
                    조회
                  </button>
                  {!isScheduleDateRangeDraftValid && (
                    <small className="schedule-detail-date-search-error">
                      시작일은 종료일보다 늦을 수 없습니다.
                    </small>
                  )}
                </form>
                {scheduleDetailHorizon && (
                  <div className="schedule-detail-horizon">
                    <span>
                      현재 일정은{" "}
                      <strong>
                        {formatScheduleDate(scheduleDetailHorizon.throughDate)}
                      </strong>
                      까지 등록되어 있습니다.
                    </span>
                    {scheduleDetailVehicle.isRandomSchedule !== true && (
                      <button
                        disabled={
                          !scheduleDetailVehicle.isActive ||
                          pendingSchedulePeriodVehicleId !== null ||
                          pendingScheduleAddVehicleId !== null
                        }
                        onClick={() => void extendSchedulePeriod()}
                        type="button"
                      >
                        {pendingSchedulePeriodVehicleId ===
                        scheduleDetailVehicle.id
                          ? "추가 중..."
                          : "다음 관리 주기 일정 추가"}
                      </button>
                    )}
                    <button
                      disabled={
                        !scheduleDetailVehicle.isActive ||
                        pendingScheduleAddVehicleId !== null ||
                        pendingSchedulePeriodVehicleId !== null
                      }
                      onClick={openScheduleAddDialog}
                      type="button"
                    >
                      {pendingScheduleAddVehicleId ===
                      scheduleDetailVehicle.id
                        ? "추가 중..."
                        : "세차 일정 한 건 추가"}
                    </button>
                    {!scheduleDetailVehicle.isActive ? (
                      <small>세차 중단 차량은 일정을 추가할 수 없습니다.</small>
                    ) : null}
                  </div>
                )}
                <div
                  aria-label="선택한 날짜 범위의 세차 일정"
                  className="schedule-detail-window"
                >
                  {scheduleDetailTimelineEntries.length ? (
                    <div className="schedule-detail-entry-list">
                      {scheduleDetailTimelineEntries.map(
                        renderScheduleDetailEntry,
                      )}
                    </div>
                  ) : (
                    <div className="schedule-detail-empty">
                      선택한 기간에 세차 일정이 없습니다.
                    </div>
                  )}
                </div>
              </section>
            </div>
            {isScheduleAddDialogOpen && (
              <div
                className="vehicle-summary-backdrop schedule-add-backdrop"
                onClick={() => {
                  if (pendingScheduleAddVehicleId === null) {
                    setIsScheduleAddDialogOpen(false);
                  }
                }}
              >
                <section
                  aria-labelledby="schedule-add-title"
                  aria-modal="true"
                  className="vehicle-summary-dialog schedule-add-dialog"
                  onClick={(event) => event.stopPropagation()}
                  role="dialog"
                >
                  <header className="vehicle-summary-header">
                    <div>
                      <span className="eyebrow">
                        <span className="eyebrow-dot" /> 세차 일정
                      </span>
                      <h2 id="schedule-add-title">추가할 날짜를 선택해 주세요</h2>
                      <p>
                        {formatVehiclePlate(scheduleDetailVehicle.plate)} 세차 일정을 지정한 날짜에
                        추가합니다.
                      </p>
                    </div>
                    <button
                      aria-label="일정 추가 창 닫기"
                      className="vehicle-summary-close"
                      disabled={pendingScheduleAddVehicleId !== null}
                      onClick={() => setIsScheduleAddDialogOpen(false)}
                      type="button"
                    >
                      ×
                    </button>
                  </header>
                  <form
                    className="schedule-add-form"
                    onSubmit={(event) => void addWashSchedule(event)}
                  >
                    <label>
                      <span>세차 날짜</span>
                      <input
                        autoFocus
                        disabled={pendingScheduleAddVehicleId !== null}
                        onChange={(event) =>
                          setScheduleAddDateDraft(event.target.value)
                        }
                        required
                        type="date"
                        value={scheduleAddDateDraft}
                      />
                    </label>
                    {scheduleAddError && (
                      <div className="notice notice-error" role="alert">
                        {scheduleAddError}
                      </div>
                    )}
                    <footer className="vehicle-summary-footer">
                      <button
                        className="vehicle-summary-cancel"
                        disabled={pendingScheduleAddVehicleId !== null}
                        onClick={() => setIsScheduleAddDialogOpen(false)}
                        type="button"
                      >
                        취소
                      </button>
                      <button
                        className="submit-button"
                        disabled={
                          !scheduleAddDateDraft ||
                          pendingScheduleAddVehicleId !== null
                        }
                        type="submit"
                      >
                        {pendingScheduleAddVehicleId !== null
                          ? "추가 중..."
                          : "일정 추가"}
                      </button>
                    </footer>
                  </form>
                </section>
              </div>
            )}
          </section>
        </div>
      )}
      {postponementMemoTarget && (
        <div
          className="vehicle-summary-backdrop postponement-memo-backdrop"
          onClick={closePostponementMemo}
        >
          <section
            aria-labelledby="postponement-memo-title"
            aria-modal="true"
            className="vehicle-summary-dialog schedule-add-dialog"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <header className="vehicle-summary-header">
              <div>
                <span className="eyebrow">
                  <span className="eyebrow-dot" /> 세차 일정
                </span>
                <h2 id="postponement-memo-title">
                  {postponementMemoTarget.kind === "postponement"
                    ? "세차 일정 연기"
                    : "특이 사항"}
                </h2>
                <p>
                  {formatVehiclePlate(
                    vehicles.find(
                      (vehicle) =>
                        vehicle.id === postponementMemoTarget.vehicleId,
                    )?.plate ?? "차량",
                  )}{" "}
                  · {formatScheduleDate(postponementMemoTarget.date)}
                </p>
              </div>
              <button
                aria-label="특이 사항 창 닫기"
                className="vehicle-summary-close"
                disabled={isSavingPostponementMemo}
                onClick={closePostponementMemo}
                type="button"
              >
                ×
              </button>
            </header>
            <form
              className="schedule-add-form postponement-memo-form"
              onSubmit={(event) => {
                event.preventDefault();
                void savePostponementMemo();
              }}
            >
              {postponementMemoTarget.kind === "postponement" && (
                <label>
                  <span>연기할 날짜</span>
                  <input
                    aria-label="연기할 날짜"
                    autoFocus
                    disabled={isSavingPostponementMemo}
                    min={postponementMemoTarget.date}
                    onChange={(event) =>
                      setPostponementRescheduleDateDraft(event.target.value)
                    }
                    type="date"
                    value={postponementRescheduleDateDraft}
                  />
                </label>
              )}
              <label>
                <span>특이 사항</span>
                <textarea
                  autoFocus={postponementMemoTarget.kind === "special-note"}
                  disabled={isSavingPostponementMemo}
                  maxLength={10001}
                  onChange={(event) =>
                    setPostponementMemoDraft(event.target.value)
                  }
                  placeholder="특이 사항을 입력하세요."
                  rows={4}
                  value={postponementMemoDraft}
                />
              </label>
              {postponementMemoError && (
                <div className="notice notice-error" role="alert">
                  {postponementMemoError}
                </div>
              )}
              <footer className="vehicle-summary-footer">
                <button
                  className="vehicle-summary-cancel"
                  disabled={isSavingPostponementMemo}
                  onClick={closePostponementMemo}
                  type="button"
                >
                  취소
                </button>
                <button
                  className="submit-button"
                  disabled={
                    isSavingPostponementMemo ||
                    (postponementMemoTarget.kind === "postponement" &&
                      (!postponementRescheduleDateDraft ||
                        postponementRescheduleDateDraft <
                          postponementMemoTarget.date))
                  }
                  type="submit"
                >
                  {isSavingPostponementMemo
                    ? "저장 중..."
                    : postponementMemoTarget.kind === "special-note"
                      ? "특이 사항 저장"
                      : postponementMemoTarget.isEditing
                        ? "특이 사항 저장"
                        : "일정 연기"}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

function PayrollManagement({
  employees,
  logs,
  payments,
  onEmployeeCreate,
  onEmployeeRateSave,
  onWashLogSave,
  onPaymentSave,
  onPaymentDelete,
}: {
  employees: Employee[];
  logs: WashLog[];
  payments: PayrollPayment[];
  onEmployeeCreate: (employee: Employee) => Promise<void>;
  onEmployeeRateSave: (employee: Employee) => Promise<void>;
  onWashLogSave: (log: WashLog) => Promise<WashLog>;
  onPaymentSave: (payment: PayrollPayment) => Promise<void>;
  onPaymentDelete: (employeeId: string, month: string) => Promise<void>;
}) {
  const [selectedMonth, setSelectedMonth] = useState(() =>
    currentMonthString(new Date()),
  );
  const [logDate, setLogDate] = useState(() => localDateString(new Date()));
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [selectedApartment, setSelectedApartment] = useState("");
  const [dailyCount, setDailyCount] = useState("");
  const [employeeName, setEmployeeName] = useState("");
  const [employeeRate, setEmployeeRate] = useState("");
  const [employeeApartments, setEmployeeApartments] = useState<string[]>([]);
  const [rateInputs, setRateInputs] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [noticeType, setNoticeType] = useState<"success" | "error">("success");

  useEffect(() => {
    setRateInputs(
      Object.fromEntries(
        employees.map((employee) => [
          employee.id,
          employee.payPerVehicle === null
            ? ""
            : String(employee.payPerVehicle),
        ]),
      ),
    );
  }, [employees]);

  const activeEmployee =
    employees.find((employee) => employee.id === selectedEmployeeId) ??
    employees[0];
  const activeEmployeeId = activeEmployee?.id ?? "";
  const assignedApartments = activeEmployee?.assignedApartments ?? [];
  const activeApartment = assignedApartments.includes(selectedApartment)
    ? selectedApartment
    : assignedApartments[0] ?? "";

  useEffect(() => {
    const existing = logs.find(
      (log) =>
        log.employeeId === activeEmployeeId &&
        log.apartmentName === activeApartment &&
        log.date === logDate,
    );
    setDailyCount(existing ? String(existing.count) : "");
  }, [activeEmployeeId, activeApartment, logDate, logs]);

  const report = useMemo(() => {
    const counts = new Map<string, number>();
    for (const log of logs) {
      if (log.date.startsWith(selectedMonth)) {
        counts.set(
          log.employeeId,
          (counts.get(log.employeeId) ?? 0) + log.count,
        );
      }
    }

    const rows = employees.map((employee) => {
      const count = counts.get(employee.id) ?? 0;
      return {
        employee,
        count,
        salary:
          employee.payPerVehicle === null
            ? null
            : count * employee.payPerVehicle,
      };
    });

    return {
      rows,
      totalCount: rows.reduce((sum, row) => sum + row.count, 0),
      totalSalary: rows.reduce((sum, row) => sum + (row.salary ?? 0), 0),
      missingRates: rows.filter((row) => row.employee.payPerVehicle === null)
        .length,
    };
  }, [employees, logs, selectedMonth]);

  const monthLogs = useMemo(
    () =>
      logs
        .filter((log) => log.date.startsWith(selectedMonth))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [logs, selectedMonth],
  );

  async function persistEmployee(
    employee: Employee,
    isNew: boolean,
  ): Promise<boolean> {
    try {
      if (isNew) {
        await onEmployeeCreate(employee);
      } else {
        await onEmployeeRateSave(employee);
      }
      return true;
    } catch (error) {
      setNotice(errorMessage(error, "직원 정보를 저장하지 못했습니다."));
      setNoticeType("error");
      return false;
    }
  }

  async function addEmployee(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = employeeName.trim();
    const apartmentNames = employeeApartments;
    const rate = Number(employeeRate);

    if (!name || !apartmentNames.length || !Number.isInteger(rate) || rate < 0) {
      setNotice("직원명, 담당 아파트, 차량 1대당 급여를 확인해 주세요.");
      setNoticeType("error");
      return;
    }

    const employee: Employee = {
      id: crypto.randomUUID(),
      name,
      assignedApartments: apartmentNames,
      payPerVehicle: rate,
      createdAt: new Date().toISOString(),
    };
    if (await persistEmployee(employee, true)) {
      setEmployeeName("");
      setEmployeeRate("");
      setEmployeeApartments([]);
      setNotice(`${employee.name} 직원이 등록되었습니다.`);
      setNoticeType("success");
    }
  }

  function toggleEmployeeApartment(apartmentName: string) {
    setEmployeeApartments((selected) =>
      selected.includes(apartmentName)
        ? selected.filter((item) => item !== apartmentName)
        : [...selected, apartmentName],
    );
  }

  async function saveEmployeeRate(employee: Employee) {
    const rateValue = rateInputs[employee.id] ?? "";
    const rate = Number(rateValue);
    if (rateValue === "" || !Number.isInteger(rate) || rate < 0) {
      setNotice("차량 1대당 급여를 0원 이상의 정수로 입력해 주세요.");
      setNoticeType("error");
      return;
    }

    const updated = { ...employee, payPerVehicle: rate };
    if (await persistEmployee(updated, false)) {
      setNotice(`${employee.name} 직원의 차량당 급여를 저장했습니다.`);
      setNoticeType("success");
    }
  }

  async function recordDailyCount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const count = Number(dailyCount);
    if (
      !activeEmployee ||
      !activeApartment ||
      !Number.isInteger(count) ||
      count < 1
    ) {
      setNotice("직원, 담당 아파트와 1대 이상의 세차 대수를 입력해 주세요.");
      setNoticeType("error");
      return;
    }

    const existing = logs.find(
      (log) =>
        log.employeeId === activeEmployee.id &&
        log.apartmentName === activeApartment &&
        log.date === logDate,
    );
    try {
      await onWashLogSave({
        id: existing?.id ?? crypto.randomUUID(),
        employeeId: activeEmployee.id,
        apartmentName: activeApartment,
        date: logDate,
        count,
      });
      setNotice(`${activeEmployee.name} 직원의 ${count}대 기록을 저장했습니다.`);
      setNoticeType("success");
    } catch (error) {
      setNotice(errorMessage(error, "세차 대수를 저장하지 못했습니다."));
      setNoticeType("error");
    }
  }

  async function togglePaid(employeeId: string) {
    const existing = payments.find(
      (payment) =>
        payment.employeeId === employeeId && payment.month === selectedMonth,
    );
    try {
      if (existing) {
        await onPaymentDelete(employeeId, selectedMonth);
      } else {
        await onPaymentSave({
            employeeId,
            month: selectedMonth,
            paidAt: localDateString(new Date()),
          });
      }
    } catch (error) {
      setNotice(errorMessage(error, "급여 지급 상태를 저장하지 못했습니다."));
      setNoticeType("error");
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> 직원 관리</div>
          <h1>직원 세차 건수 · 급여</h1>
          <p>날짜와 담당 아파트별 세차 대수를 기록하고 월 급여를 확인하세요.</p>
        </div>
        <div className="heading-meta">
          <span className="secure-dot" />
          매월 1일 전월 급여 지급
        </div>
      </div>

      {notice && (
        <div className={`notice notice-${noticeType}`} role="status">
          <span className="notice-icon">
            <Icon name={noticeType === "success" ? "check" : "bell"} size={16} />
          </span>
          {notice}
          <button type="button" aria-label="알림 닫기" onClick={() => setNotice("")}>×</button>
        </div>
      )}

      <section className="payroll-period-card">
        <div>
          <span className="period-label">급여 기준 월</span>
          <strong>{selectedMonth.replace("-", "년 ")}월 세차분</strong>
        </div>
        <label className="field payroll-month-field">
          <span className="field-label">조회 월</span>
          <input
            aria-label="급여 기준 월 선택"
            type="month"
            value={selectedMonth}
            onChange={(event) => setSelectedMonth(event.target.value)}
          />
        </label>
        <div className="payday-info">
          <span className="period-label">급여 지급일</span>
          <strong>{getPayday(selectedMonth)} <small>지급</small></strong>
        </div>
      </section>

      <div className="payroll-stats">
        <article className="payroll-stat-card">
          <span className="payroll-stat-label">등록 직원</span>
          <strong>{employees.length}<small>명</small></strong>
          <span className="payroll-stat-note">담당 아파트 배정</span>
        </article>
        <article className="payroll-stat-card">
          <span className="payroll-stat-label">이번 달 세차 대수</span>
          <strong>{report.totalCount}<small>대</small></strong>
          <span className="payroll-stat-note">{selectedMonth.replace("-", "년 ")}월 기록 합계</span>
        </article>
        <article className="payroll-stat-card payroll-stat-highlight">
          <span className="payroll-stat-label">예상 급여 합계</span>
          <strong>
            {report.missingRates
              ? "단가 설정 필요"
              : formatWon(report.totalSalary)}
          </strong>
          <span className="payroll-stat-note">
            {report.missingRates
              ? `${report.missingRates}명 직원의 차량당 급여를 입력해 주세요`
              : "차량당 급여 × 세차 대수"}
          </span>
        </article>
      </div>

      <div className="payroll-forms-grid">
        <section className="form-card payroll-form-card">
          <div className="section-heading">
            <span className="section-number">01</span>
            <div>
              <h2>일일 세차 대수 기록</h2>
              <p>직원과 담당 아파트별로 그날 세차한 차량 수를 입력하세요.</p>
            </div>
          </div>
          {employees.length ? (
            <form className="payroll-entry-form" onSubmit={recordDailyCount}>
              <label className="field">
                <span className="field-label">직원 <em>*</em></span>
                <select
                  required
                  value={activeEmployeeId}
                  onChange={(event) => {
                    setSelectedEmployeeId(event.target.value);
                    setSelectedApartment("");
                  }}
                >
                  {employees.map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {employee.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">담당 아파트 <em>*</em></span>
                <select
                  required
                  value={activeApartment}
                  onChange={(event) => setSelectedApartment(event.target.value)}
                >
                  {assignedApartments.map((apartment) => (
                    <option key={apartment} value={apartment}>
                      {apartmentLabel(apartment)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">기록 날짜 <em>*</em></span>
                <input
                  required
                  type="date"
                  value={logDate}
                  onChange={(event) => setLogDate(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">세차 대수 <em>*</em></span>
                <input
                  min="1"
                  placeholder="예: 8"
                  required
                  step="1"
                  type="number"
                  value={dailyCount}
                  onChange={(event) => setDailyCount(event.target.value)}
                />
              </label>
              <button className="submit-button" type="submit">
                <Icon name="check" size={17} />
                세차 대수 기록
              </button>
              <p className="payroll-form-hint">
                같은 직원·아파트·날짜를 다시 저장하면 해당 기록을 수정합니다.
              </p>
            </form>
          ) : (
            <div className="empty-state">
              <span className="empty-icon"><Icon name="users" size={20} /></span>
              <div><strong>등록된 직원이 없어요</strong><p>직원을 먼저 등록해 주세요.</p></div>
            </div>
          )}
        </section>

        <section className="form-card payroll-form-card">
          <div className="section-heading">
            <span className="section-number">02</span>
            <div>
              <h2>직원 추가</h2>
              <p>직원별 담당 아파트와 차량 1대당 급여를 등록하세요.</p>
            </div>
          </div>
          <form className="payroll-employee-form" onSubmit={addEmployee}>
            <label className="field">
              <span className="field-label">직원명 <em>*</em></span>
              <input
                placeholder="직원 이름"
                required
                value={employeeName}
                onChange={(event) => setEmployeeName(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">차량 1대당 급여 <em>*</em></span>
              <span className="input-with-suffix">
                <input
                  min="0"
                  placeholder="금액 입력"
                  required
                  step="1"
                  type="number"
                  value={employeeRate}
                  onChange={(event) => setEmployeeRate(event.target.value)}
                />
                <span>원</span>
              </span>
            </label>
            <fieldset className="employee-apartment-fieldset">
              <legend className="field-label">담당 아파트 <em>*</em></legend>
              <div className="employee-apartment-options">
                {APARTMENTS.map((apartment) => (
                  <label className="employee-apartment-option" key={apartment.value}>
                    <input
                      checked={employeeApartments.includes(apartment.value)}
                      onChange={() => toggleEmployeeApartment(apartment.value)}
                      type="checkbox"
                    />
                    <span>{apartmentLabel(apartment.value)}</span>
                  </label>
                ))}
              </div>
              <span className="field-caption">직원이 담당하는 아파트를 모두 선택해 주세요.</span>
            </fieldset>
            <button className="submit-button" type="submit">
              <Icon name="plus" size={17} />
              직원 등록
            </button>
          </form>
        </section>
      </div>

      <section className="recent-section payroll-table-section">
        <div className="recent-heading">
          <div>
            <h2>직원별 {selectedMonth.replace("-", "년 ")}월 급여</h2>
            <p>급여는 기록한 세차 대수와 직원별 차량당 급여를 기준으로 계산합니다.</p>
          </div>
          <span className="recent-count">매월 1일 지급</span>
        </div>
        {report.rows.length ? (
          <div className="payroll-table-wrap">
            <table className="payroll-table">
              <thead>
                <tr>
                  <th scope="col">직원 · 담당 아파트</th>
                  <th scope="col">차량당 급여</th>
                  <th scope="col">세차 대수</th>
                  <th scope="col">계산 급여</th>
                  <th scope="col">지급 상태</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map(({ employee, count, salary }) => {
                  const payment = payments.find(
                    (item) =>
                      item.employeeId === employee.id &&
                      item.month === selectedMonth,
                  );
                  const rateChanged =
                    employee.payPerVehicle !==
                    (rateInputs[employee.id] === ""
                      ? null
                      : Number(rateInputs[employee.id]));
                  return (
                    <tr key={employee.id}>
                      <td>
                        <div className="employee-cell">
                          <strong>{employee.name}</strong>
                          <div className="apartment-tags">
                            {employee.assignedApartments.map((apartment) => (
                              <span className="apartment-tag" key={apartment}>
                                {apartmentLabel(apartment)}
                              </span>
                            ))}
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="employee-rate-editor">
                          <span className="rate-input-wrap">
                            <input
                              aria-label={`${employee.name} 차량 1대당 급여`}
                              min="0"
                              step="1"
                              type="number"
                              value={rateInputs[employee.id] ?? ""}
                              onChange={(event) =>
                                setRateInputs({
                                  ...rateInputs,
                                  [employee.id]: event.target.value,
                                })
                              }
                            />
                            <span>원</span>
                          </span>
                          <button
                            className="rate-save-button"
                            disabled={!rateChanged}
                            onClick={() => saveEmployeeRate(employee)}
                            type="button"
                          >
                            저장
                          </button>
                        </div>
                      </td>
                      <td>{count}대</td>
                      <td className="salary-cell">
                        {salary === null ? "단가 설정 필요" : formatWon(salary)}
                      </td>
                      <td>
                        <button
                          className={`payment-toggle ${payment ? "payment-complete" : ""}`}
                          disabled={employee.payPerVehicle === null}
                          onClick={() => togglePaid(employee.id)}
                          type="button"
                        >
                          <span />
                          {payment ? "지급 완료" : "미지급"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-icon"><Icon name="users" size={20} /></span>
            <div><strong>등록된 직원이 없어요</strong><p>직원을 등록하면 급여를 계산할 수 있어요.</p></div>
          </div>
        )}
      </section>

      <section className="recent-section payroll-history-section">
        <div className="recent-heading">
          <div>
            <h2>{selectedMonth.replace("-", "년 ")}월 일일 기록</h2>
            <p>아파트별로 저장된 세차 대수를 확인할 수 있어요.</p>
          </div>
          <span className="recent-count">{monthLogs.length}건 기록</span>
        </div>
        {monthLogs.length ? (
          <div className="wash-log-list">
            {monthLogs.map((log) => (
              <article className="wash-log-row" key={log.id}>
                <span className="wash-log-date">{log.date}</span>
                <strong>
                  {employees.find((employee) => employee.id === log.employeeId)
                    ?.name ?? "직원"}
                </strong>
                <span className="wash-log-apartment">
                  {apartmentLabel(log.apartmentName)}
                </span>
                <span className="wash-log-count">{log.count}대</span>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-icon"><Icon name="calendar" size={20} /></span>
            <div><strong>이 달에 등록된 세차 기록이 없어요</strong><p>위 양식에서 일일 세차 대수를 입력해 주세요.</p></div>
          </div>
        )}
      </section>
    </>
  );
}
