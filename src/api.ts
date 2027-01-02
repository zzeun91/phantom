import type {
  AppState,
  Employee,
  PayrollPayment,
  Vehicle,
  VehicleScheduleBackupOverwrite,
  VehicleScheduleHorizon,
  VehicleWashStatus,
  VehicleWashStatusResult,
  VehicleWashMemo,
  VehicleWashServiceOverride,
  VehicleWashAddition,
  VehicleWashCancellation,
  VehicleWashRecord,
  VehicleWashPostponementResult,
  VehicleWashReschedule,
  VehicleWashRescheduleResult,
  VehiclePostponementStatus,
  WashLog,
} from "./domain";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("서버 응답을 읽지 못했습니다.");
  }

  if (!response.ok) {
    const message =
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
        ? body.error
        : `서버 요청에 실패했습니다. (${response.status})`;
    throw new Error(message);
  }

  return body as T;
}

function jsonBody(value: unknown): string {
  return JSON.stringify(value);
}

export function loadAppState(): Promise<AppState> {
  return request<AppState>("/api/state");
}

export function createVehicle(
  vehicle: Vehicle,
): Promise<{ ok: true; billingGroupId: string | null }> {
  return request("/api/vehicles", {
    method: "POST",
    body: jsonBody(vehicle),
  });
}

export function updateVehicle(
  vehicleId: string,
  vehicle: Vehicle,
): Promise<{ ok: true; billingGroupId: string | null }> {
  return request(`/api/vehicles/${encodeURIComponent(vehicleId)}`, {
    method: "PUT",
    body: jsonBody(vehicle),
  });
}

export function deleteVehicle(vehicleId: string): Promise<{ ok: true }> {
  return request(`/api/vehicles/${encodeURIComponent(vehicleId)}`, {
    method: "DELETE",
  });
}

export function setVehicleActive(
  vehicleId: string,
  isActive: boolean,
): Promise<{ ok: true }> {
  return request(`/api/vehicles/${encodeURIComponent(vehicleId)}/status`, {
    method: "PATCH",
    body: jsonBody({ isActive }),
  });
}

export function createEmployee(employee: Employee): Promise<{ ok: true }> {
  return request("/api/employees", {
    method: "POST",
    body: jsonBody(employee),
  });
}

export function saveEmployeeRate(
  employeeId: string,
  payPerVehicle: number,
): Promise<{ ok: true }> {
  return request(`/api/employees/${encodeURIComponent(employeeId)}/rate`, {
    method: "PATCH",
    body: jsonBody({ payPerVehicle }),
  });
}

export function saveWashLog(log: WashLog): Promise<WashLog> {
  return request("/api/wash-logs", {
    method: "PUT",
    body: jsonBody(log),
  });
}

export function saveVehicleWashRecord(
  vehicleId: string,
  date: string,
): Promise<VehicleWashRecord> {
  return request("/api/vehicle-washes", {
    method: "PUT",
    body: jsonBody({ vehicleId, date }),
  });
}

export function deleteVehicleWashRecord(
  vehicleId: string,
  date: string,
): Promise<{ ok: true }> {
  const query = new URLSearchParams({ vehicleId, date });
  return request(`/api/vehicle-washes?${query.toString()}`, {
    method: "DELETE",
  });
}

export function setVehicleWashStatus(
  vehicleId: string,
  date: string,
  status: VehicleWashStatus,
  memo?: string,
): Promise<VehicleWashStatusResult> {
  return request("/api/vehicle-wash-status", {
    method: "PUT",
    body: jsonBody({
      vehicleId,
      date,
      status,
      ...(memo === undefined ? {} : { memo }),
    }),
  });
}

export function setVehicleWashMemo(
  vehicleId: string,
  date: string,
  memo: string,
  specialNote?: string,
): Promise<VehicleWashMemo> {
  return request("/api/vehicle-wash-memos", {
    method: "PUT",
    body: jsonBody({
      vehicleId,
      date,
      memo,
      ...(specialNote === undefined ? {} : { specialNote }),
    }),
  });
}

export function setVehicleWashSpecialNote(
  vehicleId: string,
  date: string,
  specialNote: string,
): Promise<VehicleWashMemo> {
  return request("/api/vehicle-wash-memos", {
    method: "PUT",
    body: jsonBody({ vehicleId, date, specialNote }),
  });
}

export function setVehicleWashServiceOverride(
  vehicleId: string,
  date: string,
  service: VehicleWashServiceOverride["service"],
): Promise<VehicleWashServiceOverride> {
  return request("/api/vehicle-wash-service-overrides", {
    method: "PUT",
    body: jsonBody({ vehicleId, date, service }),
  });
}

export function setVehicleWashReschedule(
  vehicleId: string,
  scheduledDate: string,
  rescheduledDate: string,
  cascadeFuture = false,
): Promise<VehicleWashRescheduleResult> {
  return request("/api/vehicle-wash-reschedules", {
    method: "PUT",
    body: jsonBody({ vehicleId, scheduledDate, rescheduledDate, cascadeFuture }),
  });
}

export function postponeVehicleWashSchedule(
  vehicleId: string,
  scheduledDate: string,
  rescheduledDate: string,
  status: VehiclePostponementStatus | null,
  memo: string,
): Promise<VehicleWashPostponementResult> {
  return request("/api/vehicle-wash-postponements/reschedule", {
    method: "POST",
    body: jsonBody({
      vehicleId,
      scheduledDate,
      rescheduledDate,
      status,
      memo,
    }),
  });
}

export function cancelVehicleWashSchedule(
  vehicleId: string,
  scheduledDate: string,
  restoreFromBackup = false,
): Promise<VehicleWashCancellation> {
  return request("/api/vehicle-wash-schedule-cancellations", {
    method: "POST",
    body: jsonBody({ vehicleId, scheduledDate, restoreFromBackup }),
  });
}

export function addVehicleWashSchedule(
  vehicleId: string,
  date: string,
): Promise<VehicleWashAddition> {
  return request("/api/vehicle-wash-schedule-additions", {
    method: "POST",
    body: jsonBody({ vehicleId, date }),
  });
}

export function extendVehicleSchedulePeriod(
  vehicleId: string,
): Promise<{
  horizon: VehicleScheduleHorizon;
  vehicleWashCancellations: VehicleWashCancellation[];
  vehicleWashReschedules: VehicleWashReschedule[];
}> {
  return request("/api/vehicle-schedule-horizons/extend", {
    method: "POST",
    body: jsonBody({ vehicleId }),
  });
}

export function setVehicleScheduleHorizon(
  vehicleId: string,
  throughDate: string,
): Promise<VehicleScheduleHorizon> {
  return request("/api/vehicle-schedule-horizons", {
    method: "PUT",
    body: jsonBody({ vehicleId, throughDate }),
  });
}

export function overwriteVehicleScheduleFromBackup(
  schedule: VehicleScheduleBackupOverwrite,
): Promise<{ ok: true }> {
  return request("/api/vehicle-schedule-backup-overwrite", {
    method: "PUT",
    body: jsonBody(schedule),
  });
}

export function savePayrollPayment(
  payment: PayrollPayment,
): Promise<{ ok: true }> {
  return request("/api/payments", {
    method: "PUT",
    body: jsonBody(payment),
  });
}

export function deletePayrollPayment(
  employeeId: string,
  month: string,
): Promise<{ ok: true }> {
  const query = new URLSearchParams({ employeeId, month });
  return request(`/api/payments?${query.toString()}`, { method: "DELETE" });
}
