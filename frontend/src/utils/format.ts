export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatReviewDecision(decision: string): string {
  switch (decision) {
    case 'APPROVED':
      return 'Approved';
    case 'NEEDS_INFORMATION':
      return 'Needs information';
    case 'REJECTED':
      return 'Rejected';
    default:
      return decision;
  }
}

export function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}
