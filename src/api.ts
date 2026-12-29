import type {
  AppState,
  Employee,
  PayrollPayment,
  Vehicle,
  VehicleWashStatus,
  VehicleWashStatusResult,
  VehicleWashRecord,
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
  memo = "",
): Promise<VehicleWashStatusResult> {
  return request("/api/vehicle-wash-status", {
    method: "PUT",
    body: jsonBody({ vehicleId, date, status, memo }),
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
