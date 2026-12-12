import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 120000,
});

export async function fetchHealth() {
  const { data } = await apiClient.get('/health');
  return data;
}

export async function fetchDashboardStats() {
  const { data } = await apiClient.get('/incidents/stats');
  return data;
}

export async function fetchIncidents(params = {}) {
  const { data } = await apiClient.get('/incidents', { params });
  return data.incidents;
}

export async function fetchIncidentById(id) {
  const { data } = await apiClient.get(`/incidents/${id}`);
  return data.incident;
}

export async function analyzePastedLogs({ rawLogs, serviceName, timeWindow, incidentName }) {
  const { data } = await apiClient.post('/incidents/analyze', {
    rawLogs,
    serviceName,
    timeWindow,
    incidentName,
  });
  return data;
}

export async function analyzeUploadedLogFile({ file, serviceName, timeWindow, incidentName }) {
  const formData = new FormData();
  formData.append('logFile', file);
  formData.append('serviceName', serviceName);
  formData.append('timeWindow', timeWindow);
  if (incidentName) {
    formData.append('incidentName', incidentName);
  }

  const { data } = await apiClient.post('/incidents/analyze', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

export async function updateIncidentStatus(id, status) {
  const { data } = await apiClient.patch(`/incidents/${id}`, { status });
  return data.incident;
}

export async function toggleNextStep(id, nextStepIndex, completed) {
  const { data } = await apiClient.patch(`/incidents/${id}`, {
    nextStepIndex,
    completed,
  });
  return data.incident;
}

export async function deleteIncidentById(id) {
  const { data } = await apiClient.delete(`/incidents/${id}`);
  return data;
}
