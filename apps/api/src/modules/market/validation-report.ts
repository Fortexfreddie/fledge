export type ValidationStatus = 'passed' | 'failed' | 'not checked' | 'needs manual verification';
export function overallValidationStatus(statuses: ValidationStatus[]): ValidationStatus {
  if (statuses.some((status) => status === 'failed')) return 'failed';
  if (statuses.some((status) => status === 'not checked')) return 'not checked';
  if (statuses.some((status) => status === 'needs manual verification')) return 'needs manual verification';
  return statuses.length ? 'passed' : 'not checked';
}
