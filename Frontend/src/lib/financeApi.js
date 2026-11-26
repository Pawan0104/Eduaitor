import api from "../config/axios";

/** Shared, auth-aware client for the Finance & Office rewrite. */
export const financeHttp = api;

export function financeResponseData(response, fallback = []) {
  const data = response?.data;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.students)) return data.students;
  if (Array.isArray(data?.staff)) return data.staff;
  if (Array.isArray(data?.teachers)) return data.teachers;
  if (Array.isArray(data?.products)) return data.products;
  if (Array.isArray(data?.orders)) return data.orders;
  if (Array.isArray(data?.certificates)) return data.certificates;
  if (Array.isArray(data?.documents)) return data.documents;
  if (Array.isArray(data?.payments)) return data.payments;
  if (Array.isArray(data?.Allhistory)) return data.Allhistory;
  if (Array.isArray(data?.defaulters)) return data.defaulters;
  return data ?? fallback;
}

export function asArray(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.data)) return value.data;
  return [];
}

export const money = (value) =>
  `₹${Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  })}`;

export const apiErrorMessage = (error, fallback = "Request failed") =>
  error?.response?.data?.message ||
  error?.response?.data?.error ||
  error?.message ||
  fallback;
