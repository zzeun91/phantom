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
  isBillingTiming,
  isInteriorWashesPerPeriod,
  isMobilePhoneNumber,
  isPaymentMethod,
  isService,
  isVehicleWashStatus,
  isVehicleSize,
  isInteriorWashScheduledOnDate,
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
  VehiclePostponementRecord,
  VehicleSize,
  VehicleWashRecord,
  VehicleWashStatus,
  VehicleWashStatusResult,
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

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function localDateString(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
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
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(new Date(`${date}T00:00:00`));
}

function managementPeriodLabel(period: ManagementPeriod | "") {
  return (
    MANAGEMENT_PERIODS.find((item) => item.value === period)?.label ??
    "선택해 주세요"
  );
}

function washFrequencyLabel(frequency: WashFrequency | "") {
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

function serviceLabel(service: Service) {
  switch (service) {
    case "interior":
      return "내부 세차";
    case "inside-out":
      return "내부 + 외부 세차";
    case "premium":
      return "프리미엄 세차";
    default:
      return "외부 세차";
  }
}

function vehicleServiceLabel(
  vehicle: Pick<Vehicle, "service" | "interiorWashesPerPeriod">,
) {
  const label = serviceLabel(vehicle.service);
  return vehicle.service === "inside-out" &&
    vehicle.interiorWashesPerPeriod !== null
    ? `${label} · 내부 ${vehicle.interiorWashesPerPeriod}회/관리주기`
    : label;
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
    ? `입력한 차량번호(${plate})와 등록된 차량번호(${conflict.existingPlate})가 같습니다.`
    : `뒷자리 숫자 4자리(${conflict.lastFourDigits})가 등록된 차량번호(${conflict.existingPlate})와 같습니다.`;
}

type PendingVehicleRegistration = {
  vehicle: Vehicle;
  linkedVehicleId: string | null;
  plateConflict: VehiclePlateConflict | null;
};

type ApartmentName = (typeof APARTMENTS)[number]["value"];

function vehicleNetCost(
  vehicle: Pick<
    Vehicle,
    "externalCost" | "interiorCost" | "discountCost"
  >,
) {
  return vehicle.externalCost + vehicle.interiorCost - vehicle.discountCost;
}

function vehicleVatCost(
  vehicle: Pick<
    Vehicle,
    | "externalCost"
    | "interiorCost"
    | "discountCost"
    | "vatApplicable"
  >,
) {
  return vehicle.vatApplicable ? Math.round(vehicleNetCost(vehicle) / 10) : 0;
}

function vehicleTotalCost(
  vehicle: Pick<
    Vehicle,
    | "externalCost"
    | "interiorCost"
    | "discountCost"
    | "vatApplicable"
  >,
) {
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
  vehicleSize: "" as VehicleSize | "",
  color: "",
  externalCost: "",
  interiorCost: "",
  discountCost: "",
  vatApplicable: false,
  paymentMethod: "" as PaymentMethod | "",
  billingTiming: "" as BillingTiming | "",
  payerNames: "",
  taxInvoiceRequired: false,
  businessRegistrationNumber: "",
  taxInvoiceEmail: "",
  managementPeriod: "fourWeeks" as ManagementPeriod | "",
  washFrequency: "" as WashFrequency | "",
  weekdays: [] as string[],
  startDate: "",
  service: "" as Service | "",
  interiorWashesPerPeriod: "" as InteriorWashesPerPeriod | "",
  note: "",
};

const PARKING_FLOORS = ["B1", "B2"];
const VEHICLE_BACKUP_FORMAT = "phantom-vehicle-backup";

function isVehicleBackupEntry(value: unknown): value is Vehicle {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const vehicle = value as Record<string, unknown>;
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
    typeof vehicle.service === "string"
  );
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
    "schedule" | "vehicles" | "payroll"
  >("vehicles");
  const [isCreatingVehicle, setIsCreatingVehicle] = useState(false);
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [form, setForm] = useState(initialForm);
  const [pendingVehicleRegistration, setPendingVehicleRegistration] =
    useState<PendingVehicleRegistration | null>(null);
  const [isSavingVehicle, setIsSavingVehicle] = useState(false);
  const [deletingVehicleId, setDeletingVehicleId] = useState<string | null>(
    null,
  );
  const [isImportingVehicleBackup, setIsImportingVehicleBackup] =
    useState(false);
  const vehicleBackupInputRef = useRef<HTMLInputElement>(null);
  const [registrationError, setRegistrationError] = useState("");
  const [registrationValidationError, setRegistrationValidationError] =
    useState("");
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [selectedVehicleApartments, setSelectedVehicleApartments] = useState<
    ApartmentName[]
  >(APARTMENTS.map((apartment) => apartment.value));
  const [vehicleSearch, setVehicleSearch] = useState("");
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
  const directSearchMatches = vehicleSearchTerm
    ? vehicles.filter(
        (vehicle) =>
          matchesSelectedApartment(vehicle) &&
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
      setPayments(state.payments);
      setNotice("");
    } catch (error) {
      setLoadError(true);
      setNotice(errorMessage(error, "공유 데이터를 불러오지 못했습니다."));
    } finally {
      setIsLoading(false);
    }
  }

  function exportVehicleBackup() {
    if (
      !window.confirm(
        "백업 파일에는 차량번호, 연락처, 결제 정보가 포함됩니다. 안전한 위치에 보관하시겠습니까?",
      )
    ) {
      return;
    }
    const backup = {
      format: VEHICLE_BACKUP_FORMAT,
      version: 1,
      exportedAt: new Date().toISOString(),
      vehicles,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `phantom-vehicles-${localDateString(new Date())}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    setNotice(`${vehicles.length}대 차량 정보를 백업 파일로 저장했습니다.`);
    setNoticeType("success");
  }

  async function importVehicleBackup(file: File | null) {
    if (!file) return;
    let appliedCount = 0;
    setIsImportingVehicleBackup(true);
    setNotice("");
    try {
      if (file.size > 10 * 1024 * 1024) {
        throw new Error("백업 파일은 10MB 이하만 업로드할 수 있습니다.");
      }
      const parsed: unknown = JSON.parse(await file.text());
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        throw new Error("차량 백업 파일 형식이 올바르지 않습니다.");
      }
      const backup = parsed as Record<string, unknown>;
      if (
        backup.format !== VEHICLE_BACKUP_FORMAT ||
        backup.version !== 1 ||
        !Array.isArray(backup.vehicles) ||
        backup.vehicles.length === 0 ||
        backup.vehicles.length > 1000 ||
        !backup.vehicles.every(isVehicleBackupEntry)
      ) {
        throw new Error(
          "지원하는 Phantom 차량 백업 파일이 아니거나 차량 정보가 없습니다.",
        );
      }
      const backupVehicles = backup.vehicles;
      const uniqueIds = new Set(backupVehicles.map((vehicle) => vehicle.id));
      if (uniqueIds.size !== backupVehicles.length) {
        throw new Error("백업 파일에 중복된 차량 ID가 있습니다.");
      }
      const orderedVehicles = orderBackupVehicles(backupVehicles);
      const existingIds = new Set(vehicles.map((vehicle) => vehicle.id));
      const updateCount = backupVehicles.filter((vehicle) =>
        existingIds.has(vehicle.id),
      ).length;
      const createCount = backupVehicles.length - updateCount;
      if (
        !window.confirm(
          `백업의 차량 ${backupVehicles.length}대를 병합합니다.\n새 차량 ${createCount}대 추가, 같은 ID 차량 ${updateCount}대 갱신. 백업에 없는 차량은 유지됩니다. 계속할까요?`,
        )
      ) {
        return;
      }

      for (const [index, vehicle] of orderedVehicles.entries()) {
        setNotice(`차량 백업 적용 중 (${index + 1}/${orderedVehicles.length})`);
        setNoticeType("success");
        if (existingIds.has(vehicle.id)) {
          await api.updateVehicle(vehicle.id, vehicle);
          appliedCount += 1;
        } else {
          await api.createVehicle(vehicle);
          existingIds.add(vehicle.id);
          appliedCount += 1;
          if (!vehicle.isActive) {
            await api.setVehicleActive(vehicle.id, false);
          }
        }
      }
      await refreshData();
      setNotice(
        `차량 백업을 적용했습니다. ${createCount}대 추가, ${updateCount}대 갱신했습니다.`,
      );
      setNoticeType("success");
    } catch (error) {
      if (appliedCount > 0) {
        await refreshData();
      }
      setNotice(
        appliedCount > 0
          ? `${appliedCount}대 적용 후 중단되었습니다. ${errorMessage(error, "차량 백업을 적용하지 못했습니다.")}`
          : errorMessage(error, "차량 백업을 적용하지 못했습니다."),
      );
      setNoticeType("error");
    } finally {
      setIsImportingVehicleBackup(false);
    }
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
  const estimatedBundleCosts = {
    external: selectedBundleVehicles.reduce(
      (total, vehicle) => total + vehicle.externalCost,
      costInputNumber(form.externalCost),
    ),
    interior: selectedBundleVehicles.reduce(
      (total, vehicle) => total + vehicle.interiorCost,
      costInputNumber(form.interiorCost),
    ),
    discount: selectedBundleVehicles.reduce(
      (total, vehicle) => total + vehicle.discountCost,
      costInputNumber(form.discountCost),
    ),
  };
  const estimatedBundleCost =
    estimatedBundleCosts.external +
    estimatedBundleCosts.interior -
    estimatedBundleCosts.discount;
  const estimatedVehicleNetCost =
    costInputNumber(form.externalCost) +
    costInputNumber(form.interiorCost) -
    costInputNumber(form.discountCost);
  const estimatedVehicleVat = form.vatApplicable
    ? Math.round(estimatedVehicleNetCost / 10)
    : 0;
  const estimatedBundleVat = selectedBundleVehicles.reduce(
    (total, vehicle) => total + vehicleVatCost(vehicle),
    estimatedVehicleVat,
  );
  const estimatedBundleTotal = estimatedBundleCost + estimatedBundleVat;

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
  }, [form.weekdays]);

  function toggleWeekday(day: string) {
    setForm((current) => ({
      ...current,
      weekdays: current.weekdays.includes(day)
        ? current.weekdays.filter((item) => item !== day)
        : [...current.weekdays, day].sort(
            (a, b) =>
              WEEKDAYS.findIndex((item) => item.short === a) -
              WEEKDAYS.findIndex((item) => item.short === b),
          ),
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
      weekdays: [...vehicle.weekdays],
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
        `${vehicle.plate} 차량을 삭제할까요? 해당 차량의 세차 상태 기록도 함께 삭제됩니다.`,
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
      setNotice(`${vehicle.plate} 차량과 세차 상태 기록을 삭제했습니다.`);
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
    setPayerVehicleSearch("");
    setEditingVehicleId(null);
    setRegistrationValidationError("");
    setNotice("");
    setIsCreatingVehicle(false);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const externalCost = costInputNumber(form.externalCost);
    const interiorCost = costInputNumber(form.interiorCost);
    const discountCost = costInputNumber(form.discountCost);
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
    if (!form.weekdays.length) {
      showRegistrationValidationError("세차 요일을 하나 이상 선택해 주세요.");
      return;
    }
    if (!form.startDate) {
      showRegistrationValidationError("첫 세차 예정일을 선택해 주세요.");
      return;
    }
    if (!form.managementPeriod) {
      showRegistrationValidationError("관리 주기를 선택해 주세요.");
      return;
    }
    if (!form.washFrequency) {
      showRegistrationValidationError("세차 주기를 선택해 주세요.");
      return;
    }
    if (!isService(form.service)) {
      showRegistrationValidationError("정기 세차 종류를 선택해 주세요.");
      return;
    }
    if (
      form.service === "inside-out" &&
      !isInteriorWashesPerPeriod(form.interiorWashesPerPeriod)
    ) {
      showRegistrationValidationError(
        "관리 주기당 내부 세차 횟수를 선택해 주세요.",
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
      form.managementPeriod !== "monthly" &&
      form.managementPeriod !== "twoMonths"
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
      managementPeriod: form.managementPeriod,
      washFrequency: form.washFrequency,
      weekdays: form.weekdays,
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
        setNotice(`${vehicle.plate} 차량 정보가 수정되었습니다.`);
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
      const result = await api.createVehicle(
        pendingVehicleRegistration.vehicle,
      );
      const savedVehicle = {
        ...pendingVehicleRegistration.vehicle,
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
      setForm(initialForm);
      setPayerVehicleSearch("");
      setPendingVehicleRegistration(null);
      setIsCreatingVehicle(false);
      setNotice(`${savedVehicle.plate} 차량이 등록되었습니다.`);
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

  async function handleSetVehicleWashStatus(
    vehicleId: string,
    date: string,
    status: VehicleWashStatus,
    memo: string,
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
      return saved.status === "postponed-tomorrow" ||
        saved.status === "postponed-next-week" ||
        saved.status === "postponed-other"
        ? [
            {
              vehicleId: saved.vehicleId,
              date: saved.date,
              status: saved.status,
              memo: saved.memo,
              updatedAt: saved.updatedAt,
            },
            ...remaining,
          ]
        : remaining;
    });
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
                if (item.view) setActiveView(item.view);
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
                    : "새 차량 등록"
                  : "등록된 차량"}
              </h1>
              <p>
                {isCreatingVehicle
                  ? editingVehicle
                    ? "차량 정보와 정기 세차 일정을 수정해 보세요."
                    : "차량 정보와 정기 세차 일정을 등록해 보세요."
                  : "등록된 차량을 조회하고 정기 세차 정보를 확인하세요."}
              </p>
            </div>
            <div className="vehicle-heading-actions">
              {!isCreatingVehicle && (
                <div className="heading-meta">
                  <span className="secure-dot" />
                  인증 없는 공유 DB · 테스트 데이터만 입력
                </div>
              )}
              {!isCreatingVehicle && (
                <div className="vehicle-backup-actions">
                  <button
                    className="vehicle-backup-button"
                    disabled={isImportingVehicleBackup || vehicles.length === 0}
                    onClick={exportVehicleBackup}
                    type="button"
                  >
                    백업 내보내기
                  </button>
                  <button
                    className="vehicle-backup-button"
                    disabled={isImportingVehicleBackup}
                    onClick={() => vehicleBackupInputRef.current?.click()}
                    type="button"
                  >
                    {isImportingVehicleBackup ? "백업 적용 중..." : "백업 가져오기"}
                  </button>
                  <input
                    accept="application/json,.json"
                    aria-label="차량 백업 파일 선택"
                    className="vehicle-backup-file-input"
                    onChange={(event) => {
                      const input = event.currentTarget;
                      const file = input.files?.[0] ?? null;
                      void importVehicleBackup(file).finally(() => {
                        input.value = "";
                      });
                    }}
                    ref={vehicleBackupInputRef}
                    type="file"
                  />
                </div>
              )}
              <button
                className="submit-button"
                disabled={isImportingVehicleBackup}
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

          {isCreatingVehicle && <div className="content-grid">
            <form
              className="registration-form"
              noValidate
              onSubmit={handleSubmit}
            >
              <section className="form-card">
                <div className="section-heading">
                  <span className="section-number">01</span>
                  <div>
                    <h2>차량 정보 및 차주 연락처</h2>
                    <p>
                      차량 정보와 차주 연락처를 입력해 주세요. 결제 차량은 결제 정보에서 지정합니다.
                    </p>
                  </div>
                </div>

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
              </section>

              <section className="form-card schedule-card">
                <div className="section-heading">
                  <span className="section-number">02</span>
                  <div>
                    <h2>관리 주기 및 세차 빈도</h2>
                    <p>관리 주기와 실제 세차 빈도를 각각 선택해 주세요.</p>
                  </div>
                </div>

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

                <fieldset className="weekday-fieldset">
                  <legend className="field-label">세차 요일 <em>*</em><span className="field-hint">복수 선택 가능</span></legend>
                  <div className="weekday-options">
                    {WEEKDAYS.map((day) => {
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

                <div className="schedule-extra">
                  <label className="field">
                    <span className="field-label">
                      {form.washFrequency === "monthly" ? "월간 기준일" : "첫 세차 예정일"} <em>*</em>
                    </span>
                    <input
                      name="startDate"
                      required
                      type="date"
                      value={form.startDate}
                      onChange={(event) => setForm({ ...form, startDate: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">정기 세차 종류 <em>*</em></span>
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
                        <option value="interior">내부 세차 (기존 차량)</option>
                      )}
                      <option value="standard">외부 세차</option>
                      <option value="inside-out">내부 + 외부 세차</option>
                    </select>
                  </label>
                </div>
                {form.service === "inside-out" && (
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
                      {managementPeriodLabel(form.managementPeriod)}마다 진행할 내부 세차 횟수입니다.
                    </span>
                  </label>
                )}
                {form.washFrequency === "monthly" && (
                  <p className="field-caption schedule-shift-hint">
                    {adjustMonthlyWashDate(form.startDate) !== form.startDate
                      ? `선택한 날짜(${form.startDate})가 금·토요일이므로 첫 세차는 ${adjustMonthlyWashDate(form.startDate)}(목요일)에 진행합니다.`
                      : "매월 선택한 날짜에 세차하며, 해당 날짜가 금·토요일이면 목요일로 당겨 진행합니다."}
                  </p>
                )}
                {form.service === "inside-out" && (
                  <span className="field-caption service-caption">
                    1회는 첫 외부 세차일, 2회는 첫·중간 외부 세차일에 배정합니다. 외부 세차 일정이 부족하면 가능한 날짜에만 배정됩니다.
                  </span>
                )}
                {form.service === "interior" && (
                  <span className="field-caption service-caption">
                    내부세차는 선택한 세차 주기와 요일에 맞춰 함께 관리됩니다.
                  </span>
                )}

              </section>

              <section className="form-card vehicle-cost-card">
                <div className="section-heading">
                  <span className="section-number">03</span>
                  <div>
                    <h2>세차 비용{editingVehicle ? " 수정" : ""}</h2>
                    <p>
                      {editingVehicle
                        ? "관리 주기와 관계없이 비용은 1개월(4주) 기준으로 입력합니다."
                        : "비용은 1개월(4주) 기준으로 입력하고, 가족 묶음 합계를 함께 계산합니다."}
                    </p>
                  </div>
                </div>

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
                            .map((vehicle) => `${vehicle.plate} · ${vehicle.model}`)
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
                    <span>이 차량 세차 소계</span>
                    <strong>{formatWon(estimatedVehicleNetCost)}</strong>
                  </div>
                  <div>
                    <span>이 차량 부가세</span>
                    <strong>{formatWon(estimatedVehicleVat)}</strong>
                  </div>
                  <div className="cost-total-preview-final">
                    <span>
                      {selectedBundleVehicles.length
                        ? `가족 묶음 포함 합계 (${selectedBundleVehicles.length + 1}대)`
                        : "최종 결제 금액"}
                    </span>
                    <strong>{formatWon(estimatedBundleTotal)}</strong>
                  </div>
                  <small>
                    외부 {formatWon(estimatedBundleCosts.external)} · 내부{" "}
                    {formatWon(estimatedBundleCosts.interior)} · 할인{" "}
                    {formatWon(estimatedBundleCosts.discount)}
                  </small>
                </div>
              </section>

              <section className="form-card payment-card">
                <div className="section-heading">
                  <span className="section-number">04</span>
                  <div>
                    <h2>결제 정보 및 묶음 차량</h2>
                    <p>가족 묶음에서 실제 결제하는 차량을 지정해 주세요.</p>
                  </div>
                </div>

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
                        {selectedPayerVehicle.plate} ·{" "}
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
                            <strong>{vehicle.plate}</strong>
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
                        <option key={timing.value} value={timing.value}>
                          {timing.label}
                        </option>
                      ))}
                    </select>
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
              </section>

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
                  <strong>{form.plate || "차량 번호"}</strong>
                  <span>{form.model || "차량 모델을 입력해 주세요"}</span>
                </div>
                <div className="preview-divider" />
                <div className="preview-detail">
                  <span className="detail-icon"><Icon name="clock" size={17} /></span>
                  <div>
                    <small>관리 기준 (대분류)</small>
                    <strong>{managementPeriodLabel(form.managementPeriod)}</strong>
                  </div>
                </div>
                <div className="preview-detail">
                  <span className="detail-icon"><Icon name="calendar" size={17} /></span>
                  <div>
                    <small>세차 주기 (소분류)</small>
                    <strong>{washFrequencyLabel(form.washFrequency)}</strong>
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
                    <small>세차 요일</small>
                    <strong>{form.weekdays.length ? form.weekdays.map((day) => `${day}요일`).join(", ") : "요일을 선택해 주세요"}</strong>
                  </div>
                </div>
                <div className="preview-detail">
                  <span className="detail-icon"><Icon name="sparkle" size={17} /></span>
                  <div>
                    <small>첫 세차 예정일</small>
                    <strong>
                      {formatDate(
                        form.washFrequency === "monthly"
                          ? adjustMonthlyWashDate(form.startDate)
                          : form.startDate,
                      )}
                    </strong>
                  </div>
                </div>
                <div className="next-visit">
                  <span className="next-visit-dot" />
                  <span>가장 가까운 선택 요일</span>
                  <strong>
                    {nextWash
                      ? new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric" }).format(nextWash)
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
          </div>}

          {!isCreatingVehicle && <section className="recent-section vehicle-management-list">
            <div className="recent-heading">
              <div>
                <h2>등록 차량 목록</h2>
                <p>차량별 기본 정보와 정기 세차 주기를 확인할 수 있어요.</p>
              </div>
              <span className="recent-count">
                {filteredVehicles.length}
                {selectedVehicleApartments.length !== APARTMENTS.length ||
                vehicleSearchTerm
                  ? ` / ${vehicles.length}`
                  : ""}
                대 등록
              </span>
            </div>
            <div className="vehicle-list-controls">
              <div
                aria-label="아파트별 차량 필터"
                className="vehicle-apartment-filter-options"
                role="group"
              >
                <label
                  className={`vehicle-apartment-filter-option ${selectedVehicleApartments.length === APARTMENTS.length ? "vehicle-apartment-filter-option-selected" : ""}`}
                >
                  <input
                    checked={selectedVehicleApartments.length === APARTMENTS.length}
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
                        <h3>{apartmentLabel(apartment.value)}</h3>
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
                          const bundleCost =
                            payerVehicleId === vehicle.id
                              ? vehicles
                                  .filter(
                                    (item) =>
                                      item.billingGroupId ===
                                      vehicle.billingGroupId,
                                  )
                                  .reduce(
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
                              <span className="vehicle-row-icon">
                                <Icon name="car" size={19} />
                              </span>
                              <div className="vehicle-main">
                                <strong className={vehiclePlateClassName(vehicle.plate)}>
                                  {vehicle.plate}
                                  {groupVehicles.length > 0 && (
                                    <span className="vehicle-bundle-plates">
                                      {" "}
                                      · 묶음{" "}
                                      {groupVehicles
                                        .map((item) => item.plate.slice(-4))
                                        .join(", ")}
                                    </span>
                                  )}
                                  {paymentVehicle.paymentMethod === "transfer" &&
                                    paymentVehicle.payerNames.length > 0 && (
                                      <span className="vehicle-payer-names">
                                        {" "}
                                        · 입금자명{" "}
                                        {paymentVehicle.payerNames.join(", ")}
                                      </span>
                                    )}
                                </strong>
                                <span>
                                  {[
                                    vehicle.model,
                                    vehicleSizeLabel(vehicle.vehicleSize),
                                    vehicle.apartmentBuilding
                                      ? `${vehicle.apartmentBuilding}동`
                                      : "",
                                    vehicle.parkingFloor,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                                <small className="vehicle-cost-summary">
                                  차량 {formatWon(vehicleTotalCost(vehicle))}
                                  {vehicle.vatApplicable ? " (부가세 포함)" : ""}
                                  {bundleCost !== null
                                    ? ` · 묶음 전체 ${formatWon(bundleCost)}`
                                    : ""}
                                </small>
                              </div>
                              <span className="vehicle-schedule">
                                {managementPeriodLabel(vehicle.managementPeriod)} ·{" "}
                                {washFrequencyLabel(vehicle.washFrequency)} ·{" "}
                                {vehicle.weekdays.join(", ")} · 담당{" "}
                                {employees.find((employee) =>
                                  employee.assignedApartments.includes(
                                    vehicle.apartmentName,
                                  ),
                                )?.name ?? "미배정"}
                              </span>
                              <span className="vehicle-status">
                                <span /> {vehicleServiceLabel(vehicle)}
                              </span>
                              {!vehicle.isActive && (
                                <span className="vehicle-state-badge vehicle-state-badge-suspended">
                                  일시 중단
                                </span>
                              )}
                              <div className="vehicle-row-actions">
                                <button
                                  aria-label={`${vehicle.plate} 정보 수정`}
                                  className="vehicle-edit-button"
                                  onClick={() => beginVehicleEdit(vehicle)}
                                  type="button"
                                >
                                  정보 수정
                                </button>
                                <button
                                  aria-label={`${vehicle.plate} 차량 삭제`}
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
              vehicleWashRecords={vehicleWashRecords}
              vehicles={vehicles}
              onVehicleWashStatusChange={handleSetVehicleWashStatus}
            />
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
  const bundleCosts = bundleVehicles.reduce(
    (total, item) => {
      return {
        external: total.external + item.externalCost,
        interior: total.interior + item.interiorCost,
        discount: total.discount + item.discountCost,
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
                    {vehicle.plate}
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
                  {payerVehicle ? ` · 결제 차량 ${payerVehicle.plate}` : ""}
                </dd>
              </div>
              <div>
                <dt>세차 주기</dt>
                <dd>
                  {managementPeriodLabel(vehicle.managementPeriod)} ·{" "}
                  {washFrequencyLabel(vehicle.washFrequency)} ·{" "}
                  {vehicle.weekdays.join(", ")}
                </dd>
              </div>
              <div>
                <dt>첫 세차 예정일</dt>
                <dd>
                  {formatDate(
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
                        .map((item) => `${item.plate} · ${item.apartmentName}`)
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
            <h3>차량별 세차 비용 (1개월 / 4주 기준)</h3>
            <div className="vehicle-summary-cost-list">
              {linkedVehicles.map((item) => (
                <div className="vehicle-summary-cost-row" key={item.id}>
                  <strong>
                    <span className={vehiclePlateClassName(item.plate)}>
                      {item.plate}
                    </span>{" "}
                    · {item.model}
                  </strong>
                  <span>
                    외부 {formatWon(item.externalCost)} · 내부{" "}
                    {formatWon(item.interiorCost)} · 할인{" "}
                    {formatWon(item.discountCost)} · 부가세{" "}
                    {item.vatApplicable ? formatWon(vehicleVatCost(item)) : "미적용"}
                  </span>
                  <b>{formatWon(vehicleTotalCost(item))}</b>
                </div>
              ))}
              <div className="vehicle-summary-cost-row vehicle-summary-cost-new">
                <strong>
                  <span className={vehiclePlateClassName(vehicle.plate)}>
                    {vehicle.plate}
                  </span>{" "}
                  · {vehicle.model} (신규)
                </strong>
                <span>
                  외부 {formatWon(vehicle.externalCost)} · 내부{" "}
                  {formatWon(vehicle.interiorCost)} · 할인{" "}
                  {formatWon(vehicle.discountCost)} · 부가세{" "}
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
                <span>묶음 전체 결제 금액 ({bundleVehicles.length}대)</span>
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

function ScheduleManagement({
  employees,
  logs,
  vehiclePostponements,
  vehicleWashRecords,
  vehicles,
  onVehicleWashStatusChange,
}: {
  employees: Employee[];
  logs: WashLog[];
  vehiclePostponements: VehiclePostponementRecord[];
  vehicleWashRecords: VehicleWashRecord[];
  vehicles: Vehicle[];
  onVehicleWashStatusChange: (
    vehicleId: string,
    date: string,
    status: VehicleWashStatus,
    memo: string,
  ) => Promise<VehicleWashStatusResult>;
}) {
  const [selectedDate, setSelectedDate] = useState(() =>
    localDateString(new Date()),
  );
  const [selectedApartments, setSelectedApartments] = useState<string[]>(
    () => APARTMENTS.map((apartment) => apartment.value),
  );
  const [pendingVehicleId, setPendingVehicleId] = useState<string | null>(null);
  const [statusDrafts, setStatusDrafts] = useState<
    Record<string, { status: VehicleWashStatus; memo: string }>
  >({});
  const [notice, setNotice] = useState("");
  const [noticeType, setNoticeType] = useState<"success" | "error">("success");
  const guwolApartmentNames: string[] = APARTMENTS
    .filter((apartment) => apartment.value.startsWith("구월동"))
    .map((apartment) => apartment.value);
  const selectedGuwolCount = guwolApartmentNames.filter((apartmentName) =>
    selectedApartments.includes(apartmentName),
  ).length;
  const songdoApartmentNames: string[] = APARTMENTS
    .filter((apartment) => apartment.value.startsWith("송도 그린워크"))
    .map((apartment) => apartment.value);
  const selectedSongdoCount = songdoApartmentNames.filter((apartmentName) =>
    selectedApartments.includes(apartmentName),
  ).length;

  function toggleApartmentSelection(apartmentName: string) {
    setSelectedApartments((current) =>
      current.includes(apartmentName)
        ? current.filter((name) => name !== apartmentName)
        : [...current, apartmentName],
    );
  }

  function toggleAllGuwolApartments() {
    setSelectedApartments((current) =>
        selectedGuwolCount === guwolApartmentNames.length
          ? current.filter((name) => !guwolApartmentNames.includes(name))
          : [...new Set([...current, ...guwolApartmentNames])],
    );
  }

  function toggleAllSongdoApartments() {
    setSelectedApartments((current) =>
      selectedSongdoCount === songdoApartmentNames.length
        ? current.filter((name) => !songdoApartmentNames.includes(name))
        : [...new Set([...current, ...songdoApartmentNames])],
    );
  }

  const scheduledVehicles = useMemo(
    () =>
      vehicles
        .filter(
          (vehicle) =>
            selectedApartments.includes(vehicle.apartmentName) &&
            isVehicleScheduledOnDate(vehicle, selectedDate),
        )
        .sort(
          (a, b) =>
            a.apartmentName.localeCompare(b.apartmentName) ||
            Number(a.apartmentBuilding) - Number(b.apartmentBuilding),
        ),
    [selectedApartments, selectedDate, vehicles],
  );
  const completedIds = useMemo(
    () =>
      new Set(
        vehicleWashRecords
          .filter((record) => record.date === selectedDate)
          .map((record) => record.vehicleId),
      ),
    [selectedDate, vehicleWashRecords],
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
  const scheduleApartmentGroups = [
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
    {
      label: "송도",
      apartmentNames: songdoApartmentNames,
      isSongdo: true,
    },
  ];
  const completedScheduledCount = scheduledVehicles.filter((vehicle) =>
    completedIds.has(vehicle.id),
  ).length;
  const postponedScheduledCount = scheduledVehicles.filter((vehicle) =>
    postponementsByVehicleId.has(vehicle.id),
  ).length;
  const remainingCount =
    scheduledVehicles.length -
    completedScheduledCount -
    postponedScheduledCount;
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

  function shiftSelectedDate(days: number) {
    const date = selectedDate
      ? new Date(`${selectedDate}T00:00:00`)
      : new Date();
    date.setDate(date.getDate() + days);
    setSelectedDate(localDateString(date));
  }

  async function saveVehicleWashStatus(
    vehicleId: string,
    status: VehicleWashStatus,
    memo: string,
  ) {
    const statusKey = `${selectedDate}:${vehicleId}`;
    setPendingVehicleId(vehicleId);
    setNotice("");
    try {
      await onVehicleWashStatusChange(
        vehicleId,
        selectedDate,
        status,
        memo,
      );
      setStatusDrafts((current) => {
        const next = { ...current };
        delete next[statusKey];
        return next;
      });
      setNotice(
        status === "completed"
          ? "세차 완료로 기록했습니다."
          : status === "scheduled"
            ? "세차 예정 상태로 변경했습니다."
            : "연기 상태를 저장했습니다.",
      );
      setNoticeType("success");
    } catch (error) {
      if (status !== "postponed-other") {
        setStatusDrafts((current) => {
          const next = { ...current };
          delete next[statusKey];
          return next;
        });
      }
      setNotice(errorMessage(error, "세차 상태를 저장하지 못했습니다."));
      setNoticeType("error");
    } finally {
      setPendingVehicleId(null);
    }
  }

  function selectVehicleWashStatus(
    vehicleId: string,
    status: VehicleWashStatus,
  ) {
    if (status === "postponed-other") {
      const statusKey = `${selectedDate}:${vehicleId}`;
      const existingMemo =
        statusDrafts[statusKey]?.memo ??
        postponementsByVehicleId.get(vehicleId)?.memo ??
        "";
      setStatusDrafts((current) => ({
        ...current,
        [statusKey]: { status, memo: existingMemo },
      }));
      return;
    }
    const statusKey = `${selectedDate}:${vehicleId}`;
    setStatusDrafts((current) => ({
      ...current,
      [statusKey]: { status, memo: "" },
    }));
    void saveVehicleWashStatus(vehicleId, status, "");
  }

  function updatePostponementMemo(vehicleId: string, memo: string) {
    const statusKey = `${selectedDate}:${vehicleId}`;
    setStatusDrafts((current) => ({
      ...current,
      [statusKey]: { status: "postponed-other", memo },
    }));
  }

  function renderScheduleVehicle(vehicle: Vehicle) {
    const isCompleted = completedIds.has(vehicle.id);
    const isScheduled = scheduledIds.has(vehicle.id);
    const isPending = pendingVehicleId === vehicle.id;
    const postponement = postponementsByVehicleId.get(vehicle.id);
    const statusKey = `${selectedDate}:${vehicle.id}`;
    const statusDraft = statusDrafts[statusKey];
    const currentStatus =
      statusDraft?.status ??
      (isCompleted ? "completed" : postponement?.status ?? "scheduled");
    const postponementMemo =
      statusDraft?.memo ?? postponement?.memo ?? "";
    return (
      <article className="vehicle-row schedule-vehicle-row" key={vehicle.id}>
        <span className="vehicle-row-icon">
          <Icon name="car" size={17} />
        </span>
        <span className="vehicle-main">
          <strong>
            {vehicle.plate} · {vehicle.model}
            {vehicle.color ? ` · ${vehicle.color}` : ""}
          </strong>
          <span>
            <strong className="schedule-vehicle-building">
              {vehicle.apartmentBuilding}동
            </strong>
            {vehicle.parkingFloor ? ` · ${vehicle.parkingFloor}` : ""}
            {" · "}
            {isScheduled &&
            vehicle.service === "inside-out" &&
            vehicle.interiorWashesPerPeriod !== null
              ? isInteriorWashScheduledOnDate(vehicle, selectedDate)
                ? serviceLabel("inside-out")
                : serviceLabel("standard")
              : vehicleServiceLabel(vehicle)}
          </span>
        </span>
        <select
          aria-label={`${vehicle.plate} 세차 상태`}
          className="schedule-vehicle-status-select"
          disabled={isPending || !selectedDate}
          onChange={(event) => {
            if (isVehicleWashStatus(event.target.value)) {
              selectVehicleWashStatus(vehicle.id, event.target.value);
            }
          }}
          value={currentStatus}
        >
          <option value="scheduled">세차 예정</option>
          <option
            disabled={isFutureDate && currentStatus !== "completed"}
            value="completed"
          >
            세차 완료
          </option>
          <option value="postponed-tomorrow">내일로 연기</option>
          <option value="postponed-next-week">다음주로 연기</option>
          <option value="postponed-other">그외 연기</option>
        </select>
        {currentStatus === "postponed-other" && (
          <div className="schedule-postponement-editor">
            <textarea
              aria-label={`${vehicle.plate} 연기 메모`}
              disabled={isPending}
              maxLength={5000}
              onChange={(event) =>
                updatePostponementMemo(vehicle.id, event.target.value)
              }
              placeholder="연기 사유나 일정을 입력해 주세요."
              rows={3}
              value={postponementMemo}
            />
            <button
              className="schedule-postponement-save"
              disabled={isPending || !postponementMemo.trim()}
              onClick={() =>
                void saveVehicleWashStatus(
                  vehicle.id,
                  "postponed-other",
                  postponementMemo,
                )
              }
              type="button"
            >
              {isPending ? "저장 중" : "메모 저장"}
            </button>
          </div>
        )}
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
        <div className="schedule-date-navigation">
          <button
            aria-label="이전 날짜"
            className="schedule-date-step-button schedule-date-step-button-previous"
            onClick={() => shiftSelectedDate(-1)}
            title="이전 날짜"
            type="button"
          >
            <Icon name="chevron" size={18} />
          </button>
          <label className="field schedule-date-field">
            <span className="field-label">날짜 선택</span>
            <input
              aria-label="세차 일정 날짜 선택"
              type="date"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value)}
            />
          </label>
          <button
            aria-label="다음 날짜"
            className="schedule-date-step-button"
            onClick={() => shiftSelectedDate(1)}
            title="다음 날짜"
            type="button"
          >
            <Icon name="chevron" size={18} />
          </button>
        </div>
      </div>

      <fieldset className="schedule-apartment-filter">
        <legend className="field-label">아파트 선택</legend>
        <div className="schedule-apartment-groups">
          <section className="schedule-apartment-family">
            <div className="schedule-apartment-family-heading">
              <h3>구월동</h3>
              <label
                className={`schedule-apartment-option schedule-apartment-group ${selectedGuwolCount === guwolApartmentNames.length ? "schedule-apartment-option-selected" : ""}`}
              >
                <input
                  aria-label="구월동 전체 선택"
                  checked={selectedGuwolCount === guwolApartmentNames.length}
                  onChange={toggleAllGuwolApartments}
                  type="checkbox"
                />
                <span>전체 선택</span>
                <small>{selectedGuwolCount}/2</small>
              </label>
            </div>
            <div className="schedule-apartment-options">
              {APARTMENTS.filter((apartment) =>
                guwolApartmentNames.includes(apartment.value),
              ).map((apartment) => (
                <label
                  className={`schedule-apartment-option ${selectedApartments.includes(apartment.value) ? "schedule-apartment-option-selected" : ""}`}
                  key={apartment.value}
                >
                  <input
                    checked={selectedApartments.includes(apartment.value)}
                    onChange={() => toggleApartmentSelection(apartment.value)}
                    type="checkbox"
                  />
                  <span>{apartment.value.replace("구월동 ", "")}</span>
                </label>
              ))}
            </div>
          </section>
          <section className="schedule-apartment-family">
            <div className="schedule-apartment-family-heading">
              <h3>송도</h3>
              <label
                className={`schedule-apartment-option schedule-apartment-group ${selectedSongdoCount === songdoApartmentNames.length ? "schedule-apartment-option-selected" : ""}`}
              >
                <input
                  aria-label="송도 1·2·3차 전체 선택"
                  checked={selectedSongdoCount === songdoApartmentNames.length}
                  onChange={toggleAllSongdoApartments}
                  type="checkbox"
                />
                <span>전체 선택</span>
                <small>{selectedSongdoCount}/3</small>
              </label>
            </div>
            <div className="schedule-apartment-options">
              {APARTMENTS.filter((apartment) =>
                songdoApartmentNames.includes(apartment.value),
              ).map((apartment) => (
                <label
                  className={`schedule-apartment-option ${selectedApartments.includes(apartment.value) ? "schedule-apartment-option-selected" : ""}`}
                  key={apartment.value}
                >
                  <input
                    checked={selectedApartments.includes(apartment.value)}
                    onChange={() => toggleApartmentSelection(apartment.value)}
                    type="checkbox"
                  />
                  <span>{apartment.value.replace("송도 그린워크 ", "")}</span>
                </label>
              ))}
            </div>
          </section>
        </div>
      </fieldset>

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
          <strong>{scheduledVehicles.length}<small>대</small></strong>
          <span className="schedule-stat-note">{formatDate(selectedDate)}</span>
        </article>
        <article className="schedule-stat-card schedule-stat-highlight">
          <span className="schedule-stat-label">완료</span>
          <strong>{completedScheduledCount}<small>대</small></strong>
          <span className="schedule-stat-note">예정 차량 기준</span>
        </article>
        <article className="schedule-stat-card">
          <span className="schedule-stat-label">남은 차량</span>
          <strong>{remainingCount}<small>대</small></strong>
          <span className="schedule-stat-note">완료 처리 대기</span>
        </article>
      </div>

      <section className="recent-section schedule-vehicles-section">
        <div className="recent-heading">
          <div>
            <h2>{selectedDate ? formatDate(selectedDate) : "날짜 선택"} 세차 차량</h2>
            <p>차량별 세차 상태를 선택하세요.</p>
          </div>
          <span className="recent-count">{vehiclesToDisplay.length}대</span>
        </div>
        {vehiclesToDisplay.length ? (
          <div className="schedule-apartment-results">
            {scheduleApartmentGroups.map((group) => {
              const groupVehicles = vehiclesToDisplay.filter((vehicle) =>
                group.apartmentNames.includes(vehicle.apartmentName),
              );
              if (!groupVehicles.length) return null;
              return (
                <section
                  className="schedule-apartment-result-group"
                  key={group.label}
                >
                  <div className="schedule-apartment-result-heading">
                    <h3>{group.label}</h3>
                    <span>{groupVehicles.length}대</span>
                  </div>
                  {group.isSongdo ? (
                    group.apartmentNames.map((apartmentName) => {
                      const stageVehicles = sortVehiclesByBuilding(
                        groupVehicles.filter(
                          (vehicle) =>
                            vehicle.apartmentName === apartmentName,
                        ),
                      );
                      if (!stageVehicles.length) return null;
                      return (
                        <section
                          className="schedule-songdo-stage"
                          key={apartmentName}
                        >
                          <h4>
                            {apartmentName.replace("송도 그린워크 ", "")}
                          </h4>
                          <div className="vehicle-list schedule-vehicle-list">
                            {stageVehicles.map(renderScheduleVehicle)}
                          </div>
                        </section>
                      );
                    })
                  ) : (
                    <div className="vehicle-list schedule-vehicle-list">
                      {sortVehiclesByBuilding(groupVehicles).map(
                        renderScheduleVehicle,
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
